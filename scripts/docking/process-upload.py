"""Validate and privately unpack an upload; never execute archive members or publish output."""
import argparse, json, shutil, zipfile
from pathlib import Path
from PIL import Image, ImageOps
from ingest import safe_extract
Image.MAX_IMAGE_PIXELS=40_000_000

def process(file,output):
    file=Path(file).resolve();output=Path(output).resolve();output.mkdir(parents=True,exist_ok=True)
    magic=file.read_bytes()[:16];suffix=file.suffix.lower()
    preserved=output/'preserved';preserved.mkdir(exist_ok=True)
    shutil.copy2(file,preserved/file.name)
    inputs=output/'inputs';inputs.mkdir(exist_ok=True)
    if suffix=='.zip':
        if not magic.startswith(b'PK\x03\x04'):raise ValueError('Invalid ZIP signature')
        safe_extract(file,inputs)
    elif suffix=='.pdf':
        if not magic.startswith(b'%PDF-'):raise ValueError('Invalid PDF signature')
        shutil.copy2(file,inputs/file.name)
    else:shutil.copy2(file,inputs/file.name)
    results=[]
    for source in sorted(inputs.rglob('*')):
        if not source.is_file():continue
        if source.suffix.lower()=='.pdf':
            try:import fitz
            except ImportError:raise RuntimeError('PDF processing requires PyMuPDF in the separate worker runtime')
            document=fitz.open(source)
            if document.is_encrypted or len(document)>300 or document.embfile_count():raise ValueError('Encrypted, embedded-file or excessive-page PDF')
            pages=output/'raster-pages';pages.mkdir(exist_ok=True)
            for number,page in enumerate(document):
                pix=page.get_pixmap(matrix=fitz.Matrix(1.5,1.5),alpha=False)
                if pix.width*pix.height>40_000_000:raise ValueError('PDF page pixel limit exceeded')
                pix.save(pages/f'{source.stem}-{number+1:03}.png')
            results.append({'file':source.name,'type':'pdf','pages':len(document),'status':'rendered; OCR and evidence review required'});document.close()
        else:
            with Image.open(source) as image:
                image.verify()
            with Image.open(source) as image:
                if image.format not in ['JPEG','PNG','WEBP']:raise ValueError('Unsupported image signature')
                results.append({'file':source.name,'format':image.format,'width':image.width,'height':image.height,'status':'signature verified; OCR and source review required'})
    (output/'validation.json').write_text(json.dumps(results,indent=2),encoding='utf8');print(json.dumps({'validated_files':len(results),'status':'private processing only'}))

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--file',required=True);parser.add_argument('--output',required=True);args=parser.parse_args();process(args.file,args.output)
