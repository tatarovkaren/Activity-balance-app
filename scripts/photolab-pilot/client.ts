import { FOOD_BY_ID, FOODS, type Food } from '../../src/core/photo/foods';
import { searchFoods } from '../../src/core/photo/search';
import { choosePhotoReviewFood, photoReviewDraft, photoReviewReady, type PhotoReviewLine } from '../../src/core/photo/review';

const get = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const photo = get<HTMLInputElement>('photo');
const image = get<HTMLImageElement>('preview');
const recognize = get<HTMLButtonElement>('recognize');
const manual = get<HTMLButtonElement>('manual');
const status = get('status');
const draft = get('draft');
const rows = get('rows');
const add = get<HTMLButtonElement>('add');
const finish = get<HTMLButtonElement>('finish');
const result = get('result');
const total = get('total');

type PilotLine = PhotoReviewLine & { quick?: string[] };
const meat = ['beef', 'turkey_breast', 'chicken_breast'];
const hints = new Map<string, { label: string; quick: string[] }>([
  ['rice', { label: 'Рис', quick: ['rice'] }],
  ['white rice', { label: 'Рис', quick: ['rice'] }],
  ['buckwheat groats', { label: 'Гречка', quick: ['buckwheat'] }],
  ['buckwheat', { label: 'Гречка', quick: ['buckwheat'] }],
  ['meat', { label: 'Мясо: уточни вид', quick: meat }],
  ['beef', { label: 'Мясо: уточни вид', quick: meat }],
  ['chicken', { label: 'Птица: уточни вид', quick: ['chicken_breast', 'turkey_breast'] }],
  ['turkey', { label: 'Птица: уточни вид', quick: ['turkey_breast', 'chicken_breast'] }],
  ['fried egg', { label: 'Яйцо', quick: ['egg_fried', 'egg'] }],
  ['egg', { label: 'Яйцо', quick: ['egg', 'egg_fried'] }],
  ['shrimp', { label: 'Креветки', quick: ['shrimp'] }],
  ['mussels', { label: 'Мидии', quick: ['mussels'] }],
]);
const asLine = (label: string, id: number): PilotLine => {
  const key = label.toLowerCase().replace(/\s+/g, ' ').trim();
  const hint = hints.get(key);
  if (hint) return { id, suggestion: hint.label, quick: hint.quick };
  if (/\b(chicken|turkey|poultry|duck)\b/.test(key)) {
    return { id, suggestion: 'Птица: уточни вид', quick: ['chicken_breast', 'turkey_breast'] };
  }
  if (/\b(beef|pork|steak|meat|lamb)\b/.test(key)) return { id, suggestion: 'Мясо: уточни вид', quick: meat };
  return { id, suggestion: label };
};

let lines: PilotLine[] = [];
let nextId = 0;
type EntryMode = 'photo' | 'manual';
let current: EntryMode = 'manual';
let started = 0;
let pending = false;
let completed = false;
let objectUrl: string | undefined;
let timings: Partial<Record<EntryMode, number>> = {};

function updateButtons() {
  recognize.disabled = pending || !photo.files?.[0];
  manual.disabled = pending;
  photo.disabled = pending;
  add.disabled = completed || lines.length >= 20;
  finish.disabled = completed || !photoReviewReady(lines);
}
function start(mode: EntryMode, items: string[], at: number) {
  current = mode;
  started = at;
  completed = false;
  result.textContent = '';
  draft.hidden = false;
  lines = items.length ? items.map((label, id) => asLine(label, id)) : [{ id: 0 }];
  nextId = lines.length;
  render();
}
function totals() {
  updateButtons();
  if (!photoReviewReady(lines)) {
    total.textContent = 'КБЖУ появятся после подтверждения всех строк.';
    return;
  }
  const d = photoReviewDraft(lines);
  total.textContent = `${d.kcal} ккал · Б ${d.p} г · Ж ${d.f} г · У ${d.c} г`;
}
function button(label: string, onClick: () => void, disabled = false) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'secondary';
  el.textContent = label;
  el.disabled = disabled;
  el.addEventListener('click', onClick);
  return el;
}
function render() {
  rows.replaceChildren();
  for (const line of lines) {
    const box = document.createElement('article');
    box.className = 'item';
    const heading = document.createElement('strong');
    heading.textContent = line.suggestion ? 'Подсказка: ' + line.suggestion : 'Продукт';
    const choice = document.createElement('p');
    choice.textContent = line.food ? 'Выбрано: ' + line.food.name : 'Выбери продукт';
    const search = document.createElement('input');
    search.placeholder = 'Поиск в справочнике';
    search.setAttribute('aria-label', 'Поиск в справочнике');
    search.disabled = completed;
    const chips = document.createElement('div');
    chips.className = 'chips';
    const setFood = (food: Food) => {
      const next = choosePhotoReviewFood(line, food);
      if (line.food?.id !== food.id) next.grams = undefined;
      lines = lines.map(x => x.id === line.id ? next : x);
      render();
      [...rows.querySelectorAll<HTMLInputElement>('input[type=number]')][lines.findIndex(x => x.id === line.id)]?.focus();
    };
    const showMatches = () => {
      const q = search.value.trim();
      const candidates = q ? searchFoods(q, FOODS, 8).map(hit => hit.food) :
        (line.quick || []).map(id => FOOD_BY_ID[id]).filter(Boolean);
      chips.replaceChildren(...candidates.map(food => button(food.name, () => setFood(food), completed)));
    };
    search.addEventListener('input', showMatches);
    showMatches();
    const grams = document.createElement('input');
    grams.type = 'number';
    grams.min = '1';
    grams.max = '5000';
    grams.step = '1';
    grams.inputMode = 'numeric';
    grams.placeholder = 'Вес, г';
    grams.setAttribute('aria-label', 'Вес, г');
    grams.value = line.grams === undefined ? '' : String(line.grams);
    grams.disabled = completed;
    grams.addEventListener('input', () => {
      line.grams = grams.value === '' ? undefined : grams.valueAsNumber;
      totals();
    });
    box.append(heading, choice, search, chips, grams, button('Убрать строку', () => {
      lines = lines.filter(x => x !== line);
      render();
    }, completed));
    rows.append(box);
  }
  totals();
}
async function toJpeg(file: File) {
  if (!objectUrl || file.size > 20 * 1024 * 1024) throw new Error('format');
  const decoded = new Image();
  decoded.src = objectUrl;
  await decoded.decode();
  if (!decoded.naturalWidth || !decoded.naturalHeight || decoded.naturalWidth * decoded.naturalHeight > 60_000_000) throw new Error('size');
  const scale = Math.min(1, 768 / Math.max(decoded.naturalWidth, decoded.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(decoded.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(decoded.naturalHeight * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('decode');
  ctx.drawImage(decoded, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('encode')), 'image/jpeg', 0.9));
}
photo.addEventListener('change', () => {
  if (objectUrl) URL.revokeObjectURL(objectUrl);
  const file = photo.files?.[0];
  objectUrl = file ? URL.createObjectURL(file) : undefined;
  if (objectUrl) image.src = objectUrl;
  else image.removeAttribute('src');
  image.hidden = !objectUrl;
  status.textContent = '';
  timings = {};
  draft.hidden = true;
  updateButtons();
});
recognize.addEventListener('click', async () => {
  const file = photo.files?.[0];
  if (!file || pending) return;
  const at = performance.now();
  pending = true;
  draft.hidden = true;
  status.textContent = 'Распознаю продукты…';
  updateButtons();
  try {
    const body = await toJpeg(file).catch(() => { throw new Error('photo-decode'); });
    const res = await fetch('/api/recognize', { method: 'POST', body, signal: AbortSignal.timeout(65000) });
    if (res.status === 504) throw new Error('model-timeout');
    if (res.status === 409) throw new Error('busy');
    if ([400, 413, 415].includes(res.status)) throw new Error('photo-upload');
    if (!res.ok) throw new Error('model');
    const { items }: { items: string[] } = await res.json();
    if (!items.length) throw new Error('no items');
    status.textContent = 'Черновик готов. Веса по фото не подставляются.';
    start('photo', items, at);
  } catch (error) {
    const detail = error instanceof Error ? error.message : '';
    status.textContent = error instanceof DOMException && error.name === 'TimeoutError'
      ? 'Ответ не успел прийти. Можно продолжить вручную.'
      : detail === 'model-timeout' ? 'Модель не успела обработать фото. Можно продолжить вручную.'
      : detail === 'no items' ? 'Модель не предложила продукты. Можно продолжить вручную.'
      : detail === 'busy' ? 'Фотолаб уже обрабатывает фото. Можно продолжить вручную.'
      : detail === 'photo-decode' || detail === 'photo-upload' ? 'Фото не удалось подготовить или загрузить. Можно продолжить вручную.'
      : error instanceof TypeError ? 'Не удалось связаться с Фотолабом. Можно продолжить вручную.'
      : 'Распознавание не удалось. Можно продолжить вручную.';
    start('manual', [], performance.now());
  } finally {
    pending = false;
    updateButtons();
  }
});
manual.addEventListener('click', () => {
  status.textContent = 'Ручной ввод: фото не отправляется.';
  start('manual', [], performance.now());
});
add.addEventListener('click', () => {
  if (completed || lines.length >= 20) return;
  lines.push({ id: nextId++ });
  render();
});
finish.addEventListener('click', () => {
  if (completed || !photoReviewReady(lines)) return;
  completed = true;
  timings[current] = (performance.now() - started) / 1000;
  const time = new Intl.NumberFormat('ru', { maximumFractionDigits: 1 });
  const summary = (timings.photo !== undefined ? 'По фото: ' + time.format(timings.photo) + ' с. ' : '') +
    (timings.manual !== undefined ? 'Вручную: ' + time.format(timings.manual) + ' с. ' : '');
  result.textContent = summary + 'В дневник ничего не записано.';
  render();
});
