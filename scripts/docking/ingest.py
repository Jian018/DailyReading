"""Deterministic private image inventory. Requires Pillow; never publishes source material.

python scripts/docking/ingest.py --source DIR --ocr-dir DIR --output PRIVATE_DIR
OCR JSON is emitted by the bundled Windows OCR helper, or supplied by a reviewed OCR workflow.
Figure regions are candidates until reviewed, not asserted to be complete approved drawings.
"""
import argparse, hashlib, json, re, shutil, zipfile
from pathlib import Path, PurePosixPath
from PIL import Image, ImageOps, ImageStat

MAX_MEMBERS = 2000
MAX_UNCOMPRESSED = 500 * 1024 * 1024
ALLOWED = {'.jpg', '.jpeg', '.png', '.webp', '.pdf'}

def safe_extract(archive, destination):
    """Reject traversal, absolute/drive paths, symlinks, ZIP bombs and active files."""
    destination = Path(destination).resolve()
    with zipfile.ZipFile(archive) as z:
        members = z.infolist()
        if len(members) > MAX_MEMBERS or sum(item.file_size for item in members) > MAX_UNCOMPRESSED:
            raise ValueError('Archive extraction limit exceeded')
        for item in members:
            name = item.filename.replace('\\', '/')
            path = PurePosixPath(name)
            target = (destination / name).resolve()
            if path.is_absolute() or '..' in path.parts or ':' in name or not target.is_relative_to(destination) or ((item.external_attr >> 16) & 0o170000) == 0o120000:
                raise ValueError('Unsafe ZIP member')
            if item.is_dir():
                continue
            if target.suffix.lower() not in ALLOWED or (item.file_size > 1024*1024 and item.file_size / max(1, item.compress_size) > 200):
                raise ValueError('Unsupported or suspicious ZIP member')
        for item in members:
            target = (destination / item.filename.replace('\\', '/')).resolve()
            if item.is_dir():
                target.mkdir(parents=True, exist_ok=True)
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                if target.exists():
                    raise ValueError('ZIP member would overwrite an existing source')
                with z.open(item) as src, target.open('xb') as dst:
                    shutil.copyfileobj(src, dst, 1024*1024)

def photographed_pages(stem):
    # Dataset-specific page mapping, visually checked against printed page labels.
    match = re.fullmatch(r'IMG_(\d+)', stem, re.I)
    if not match: return []
    number = int(match[1])
    if number == 9422: return [7]
    if not 9423 <= number <= 9463: return []
    start = 8 + (number-9423)*2 - (2 if number >= 9448 else 0)
    return [start] if number == 9463 else [start, start+1]

def module_for(pages):
    page = min(pages or [0])
    for last, module in [(7,'fundamentals'),(9,'safety'),(13,'bottom-inspection'),(19,'docking-survey'),(28,'shell-defects'),(33,'stern-frame'),(53,'rudder'),(61,'propeller'),(67,'anchor'),(76,'anchor-chain'),(83,'valves'),(99,'technical-coordination')]:
        if page <= last: return 'module-'+module
    return None

CURATED = {
 'IMG_9422': ('syncrolift', 'Syncrolift and shore transfer arrangement', '升船平台与岸上移船布置', [.14,.045,.85,.41]),
 'IMG_9423': ('dock-support', 'Dock support and safety illustrations', '坞内支撑与安全示意图', [.055,.07,.49,.41]),
 'IMG_9424': ('bottom-view', 'Bottom inspection viewing illustrations', '船底检查观察示意图', [.73,.14,.94,.84]),
 'IMG_9430': ('shell-damage', 'Hull damage photographs in the source', '原始资料中的船壳损伤照片', [.07,.14,.47,.85]),
 'IMG_9434': ('stern-frame', 'Stern-frame structural arrangements', '艉框架结构布置图', [.06,.15,.49,.49]),
 'IMG_9436': ('rudder-types', 'Rudder arrangements with one and two pintles', '单舵销与双舵销布置', [.54,.15,.84,.62]),
 'IMG_9447': ('propeller-damage', 'Propeller surface damage photographs', '螺旋桨表面损伤照片', [.095,.13,.46,.62]),
 'IMG_9451': ('anchor-parts', 'Anchor component identification', '锚的部件识别图', [.06,.48,.49,.91]),
 'IMG_9455': ('joining-shackles', 'Anchor-chain joining arrangements', '锚链连接布置图', [.50,.13,.95,.70]),
 'IMG_9460': ('valve-parts', 'Butterfly valve: spindle, disc and seat', '蝶阀：阀轴、阀盘与阀座', [.54,.065,.87,.30]),
 'IMG_9462': ('survey-record', 'Survey reporting and measurement examples', '检验记录与测量示例', [.07,.12,.49,.91]),
}

def ingest(source, ocr_dir, output):
    source, ocr_dir, output = Path(source).resolve(), Path(ocr_dir).resolve(), Path(output).resolve()
    if source == output or source.is_relative_to(output) or output.is_relative_to(source):
        raise ValueError('Source and output directories must be separate')
    for name in ['originals','pages','figures','ocr']:
        (output/name).mkdir(parents=True, exist_ok=True)
    content, assets, inventory = [], [], []
    seen_hashes, pages_seen = {}, set()
    for path in sorted(source.rglob('*')):
        if not path.is_file(): continue
        rel = path.relative_to(source).as_posix()
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        sid = 'source-'+re.sub('[^a-z0-9_-]', '-', path.stem.lower())
        if any(row['id'] == sid for row in content): sid += '-'+digest[:8]
        duplicate = seen_hashes.get(digest)
        if path.stem.upper() == 'IMG_9448': duplicate = 'source-img_9447'  # visibly repeated photographed spread, not identical bytes
        seen_hashes[digest] = sid
        original = output/'originals'/rel; original.parent.mkdir(parents=True,exist_ok=True)
        if original.exists() and hashlib.sha256(original.read_bytes()).hexdigest() != digest:
            raise ValueError('Existing preserved original differs from input')
        if not original.exists(): shutil.copy2(path,original)
        pages = photographed_pages(path.stem); pages_seen.update(pages)
        module = module_for(pages)
        ocr_path = ocr_dir/(path.stem+'.json')
        ocr = json.loads(ocr_path.read_text(encoding='utf-8-sig')) if ocr_path.exists() else {'text':'','lines':[]}
        if ocr_path.exists(): shutil.copy2(ocr_path,output/'ocr'/ocr_path.name)
        flags = ['Historical photographed extract; edition and current applicability not established', 'Perspective and book curvature present; no numerical labels inferred']
        if duplicate: flags.append('Duplicate photographed spread; both originals preserved')
        record = {'id':sid,'filename':rel,'type':path.suffix.lower(),'bytes':path.stat().st_size,'sha256':digest,'pages':pages,'module_id':module,'duplicate_of':duplicate,'status':'processed','verification':'OCR unverified; visual comparison required','flags':flags,'text':ocr['text'],'captions':[],'assets':[]}
        if path.suffix.lower() not in {'.jpg','.jpeg','.png','.webp'}:
            record['status']='unsupported_for_image_extraction';flags.append('Requires PDF processor or manual review');inventory.append(record);continue
        with Image.open(path) as raw:
            image=ImageOps.exif_transpose(raw).convert('RGB'); width,height=image.size
            record.update(width=width,height=height,orientation_corrected=raw.size!=image.size,quality='Readable photograph; OCR may omit small print or figure labels',readability='OCR plus visual review required')
            if not ocr['text'].strip(): flags.append('No OCR text available')
            if 'IMG_9452' in path.stem: flags.append('Photograph-dominant spread; sparse OCR is expected')
            if len(pages)==2: flags.append('Two-page spread identified; separate page derivatives retained')
            original_id='original-'+sid[7:]; preview_id='page-'+sid[7:]
            base={'source_id':sid,'module_id':module,'filename':rel,'pages':pages,'figure_number':None,'original_caption':None,'mime':'image/jpeg','verification':'Original source; historical applicability unverified','metadata':{'sha256':digest,'duplicate_of':duplicate}}
            assets.append({**base,'id':original_id,'title':f'Preserved original · {path.name}','title_cn':'未经裁切的原始照片','category':'Preserved Original','object_key':f'originals/{rel}','width':width,'height':height,'original_id':None,'description_en':'Unchanged original bytes. Inspect labels and measurements here.','description_cn':'原始字节完整保留，可核对原有标注和尺寸。'})
            # Only deterministic EXIF orientation and a 2% outer trim; no resynthesised pixels.
            crop=image.crop((round(width*.02),round(height*.02),round(width*.98),round(height*.98)))
            crop.thumbnail((1900,1900)); crop.save(output/'pages'/(sid+'.jpg'),quality=89,optimize=True)
            assets.append({**base,'id':preview_id,'title':f'Textbook source · pages {", ".join(map(str,pages)) or "unidentified"}','title_cn':'教材原始页面','category':'Original Textbook Page','object_key':f'pages/{sid}.jpg','width':crop.width,'height':crop.height,'original_id':original_id,'description_en':'Optimised source view, linked to the preserved original.','description_cn':'优化显示的来源页面，保留原始照片供核对。'})
            record['assets'] += [original_id,preview_id]
            if len(pages)==2:
                for side,page in enumerate(pages):
                    page_image=image.crop((int(width*(.02 if side==0 else .49)),int(height*.04),int(width*(.51 if side==0 else .98)),int(height*.97)))
                    page_image.thumbnail((1500,1800)); page_id=f'{preview_id}-p{page}'
                    page_image.save(output/'pages'/(page_id+'.jpg'),quality=92,optimize=True)
                    assets.append({**base,'id':page_id,'pages':[page],'title':f'Page {page} · source detail','title_cn':f'第 {page} 页','category':'Original Textbook Page','object_key':f'pages/{page_id}.jpg','width':page_image.width,'height':page_image.height,'original_id':original_id,'description_en':'Approximate page separation. Gutter curvature remains; compare the original spread.','description_cn':'按页面分离的视图，书脊弯曲仍保留，可对照原始跨页照片。'})
                    record['assets'].append(page_id)
            if path.stem.upper() in CURATED:
                slug,title,cn,box=CURATED[path.stem.upper()]; fig_id='figure-'+slug
                figure=image.crop(tuple(round(value*(width if i%2==0 else height)) for i,value in enumerate(box)))
                figure.thumbnail((1500,1500));figure.save(output/'figures'/(fig_id+'.jpg'),quality=94,optimize=True)
                assets.append({**base,'id':fig_id,'title':title,'title_cn':cn,'category':'Technical Diagram' if slug not in ['syncrolift','propeller-damage','shell-damage'] else 'Actual Damage Photograph' if slug!='syncrolift' else 'Inspection Photograph','object_key':f'figures/{fig_id}.jpg','width':figure.width,'height':figure.height,'original_id':original_id,'verification':'Source crop; labels and completeness require comparison with original','description_en':'Source illustration group extracted for its learning context; not a newly approved engineering drawing.','description_cn':'用于相应学习主题的原始图组裁切，并非新批准的工程图。','metadata':{'crop_box_normalized':box,'annotations':[]}})
                record['assets'].append(fig_id)
            # Account for every OCR-detected caption, preserving coordinates and candidate status.
            for line in ocr['lines']:
                if not re.search(r'\b(?:Fig\.?|Photo|Table)\s*\d',line['text'],re.I): continue
                words=line.get('words',[])
                if not words: continue
                matches=[word for word in words if re.search(r'^(?:Fig\.?|Photo|Table)',word['text'],re.I)]
                if not matches: continue
                word=matches[0];x=word['x']/ocr['width'];y=word['y']/ocr['height']
                if y<.08: continue
                bounds=[.025 if x<.5 else .49,max(.03,y-.24),.51 if x<.5 else .98,min(.97,y+.04)]
                candidate=image.crop(tuple(round(value*(width if i%2==0 else height)) for i,value in enumerate(bounds)))
                if candidate.width<100 or candidate.height<100: continue
                caption=line['text'];num=re.search(r'(?:Fig\.?|Photo|Table)\s*[\d.]+',caption,re.I)
                figure_number=num.group(0) if num else None; cid=f'candidate-{sid[7:]}-{len(record["captions"])+1}'
                candidate.thumbnail((1100,1100));candidate.save(output/'figures'/(cid+'.jpg'),quality=90,optimize=True)
                assets.append({**base,'id':cid,'title':figure_number or 'Caption-linked source detail','title_cn':'待核对的图注关联裁切','category':'Technical Table' if caption.lower().startswith('table') else 'Actual Damage Photograph' if caption.lower().startswith('photo') else 'Engineering Drawing','object_key':f'figures/{cid}.jpg','figure_number':figure_number,'original_caption':caption,'width':candidate.width,'height':candidate.height,'original_id':original_id,'verification':'Unverified automatic crop candidate; may include text or part of an adjacent figure','description_en':'Inspect the original to confirm the caption, crop boundary and completeness before publication.','description_cn':'发布前须对照原图确认图注、裁切边界与图形完整性。','metadata':{'crop_box_normalized':bounds,'caption_ocr':caption,'annotations':[]}})
                record['captions'].append({'asset_id':cid,'text':caption,'figure_number':figure_number,'verification':'OCR unverified'});record['assets'].append(cid)
            record.update(preview_id=preview_id,original_id=original_id)
            content.append({'id':sid,'kind':'source','module_id':module,'title':f'{path.name} · pages {", ".join(map(str,pages)) or "unidentified"}','position':len(inventory),'data':{**record,'subject':module.replace('module-','').replace('-',' ') if module else 'Unclassified'}})
            inventory.append(record)
    (output/'source-inventory.json').write_text(json.dumps(inventory,ensure_ascii=False,indent=2),encoding='utf8')
    (output/'source-library.json').write_text(json.dumps({'content':content,'assets':assets},ensure_ascii=False,indent=2),encoding='utf8')
    missing=sorted(set(range(1,max(pages_seen or [1])+1))-pages_seen)
    report={'original_files':len(inventory),'original_bytes':sum(row['bytes'] for row in inventory),'unique_identified_pages':len(pages_seen),'missing_page_numbers':missing,'duplicate_sources':[row['filename'] for row in inventory if row['duplicate_of']],'assets':len(assets),'curated_figure_groups':sum(a['id'].startswith('figure-') for a in assets),'automatic_crop_candidates':sum(a['id'].startswith('candidate-') for a in assets),'publication_status':'Needs source/crop verification; no original or derivative has been uploaded publicly'}
    (output/'coverage-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8');print(json.dumps(report,ensure_ascii=False))

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--source',required=True);parser.add_argument('--ocr-dir',required=True);parser.add_argument('--output',required=True)
    args=parser.parse_args();ingest(args.source,args.ocr_dir,args.output)
