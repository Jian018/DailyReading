export class DockingError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const LEVELS = ['B1', 'B2', 'C1', 'Professional'];
export const CONTENT_STATES = ['draft', 'needs_verification', 'reviewed', 'published', 'archived'];
export const RECORD_KINDS = ['progress', 'bookmark', 'vocabulary', 'preferences', 'recent_image'];
export const ID = /^[a-z0-9][a-z0-9_-]{0,99}$/;
export function requireId(value) {
  if (typeof value !== 'string' || !ID.test(value)) throw new DockingError(400, 'Invalid record identifier.');
  return value;
}
export function boundedText(value, max, label, empty = false) {
  if (typeof value !== 'string' || value.length > max || (!empty && !value.trim())) throw new DockingError(400, `Invalid ${label}.`);
  return value.trim();
}
export function publicArticle(version) {
  const copy = structuredClone(version);
  // Answer keys and distractor explanations are released only after submission.
  copy.data.quizzes = (copy.data.quizzes || []).map(({ answer, accepted_answers, explanation_en, explanation_cn, incorrect_explanations, ...question }) => question);
  return copy;
}
export function gradeQuiz(version, answers) {
  if (!Array.isArray(answers) || answers.length !== version.quizzes.length || !answers.length || answers.length > 30) throw new DockingError(400, 'Answer every question before submitting.');
  let criticalError = false;
  const results = version.quizzes.map((question, index) => {
    const given = answers[index];
    if (question.type === 'blank') {
      if (typeof given !== 'string' || given.length > 200) throw new DockingError(400, 'Invalid written answer.');
    } else if (!Number.isInteger(given) || given < 0 || given >= question.options.length) throw new DockingError(400, 'Select an answer for every question.');
    const normalize = text => String(text).trim().toLowerCase().replace(/[.,!?]+$/g, '');
    const correct = question.type === 'blank' ? (question.accepted_answers || [question.answer]).some(answer => normalize(answer) === normalize(given)) : given === question.answer;
    if (question.critical && !correct) criticalError = true;
    return { id: question.id, given, correct, answer: question.answer, explanation_en: question.explanation_en,
      explanation_cn: question.explanation_cn, incorrect_explanations: question.incorrect_explanations, source_ids: question.source_ids, topic: question.topic };
  });
  const score = Math.round(results.filter(result => result.correct).length / results.length * 100);
  return { results, score, critical_error: criticalError, passed: score >= 80 && !criticalError };
}
export function scheduleVocabulary(previous = {}, rating, now = new Date()) {
  if (!['again', 'hard', 'good', 'learned'].includes(rating)) throw new DockingError(400, 'Invalid vocabulary rating.');
  const repetitions = rating === 'again' ? 0 : (previous.repetitions || 0) + 1;
  const interval = rating === 'again' ? 0 : rating === 'hard' ? 1 : [1, 3, 7, 14, 30, 60][Math.min(repetitions - 1, 5)];
  return { ...previous, repetitions, interval_days: interval, status: rating === 'learned' ? 'learned' : rating === 'again' || rating === 'hard' ? 'difficult' : 'learning',
    reviewed_at: now.toISOString(), due_at: new Date(now.getTime() + (interval ? interval * 86400000 : 600000)).toISOString() };
}
export function assertSafeUpload(name, mime, size) {
  const allowed = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.pdf': 'application/pdf', '.zip': 'application/zip' };
  const extension = typeof name === 'string' ? name.slice(name.lastIndexOf('.')).toLowerCase() : '';
  if (!allowed[extension] || allowed[extension] !== mime || /[/\\\x00-\x1f]/.test(name) || name.length > 180 || !Number.isInteger(size) || size <= 0 || size > 200 * 1024 * 1024) {
    throw new DockingError(400, 'Upload a JPEG, PNG, WebP, PDF or ZIP file under 200 MB.');
  }
  return extension;
}
