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
const oilWeights = [5, 10, 20] as const;
const details = get('details');

type Extra = 'cheese' | 'oil';
type Answer = 'no' | 'yes' | 'unknown' | 'included';
type Suggestion = string | { name: string; estimatedGrams?: number };
type PilotLine = PhotoReviewLine & { quick?: string[]; addedFor?: Extra };
const extras = ['cheese', 'oil'] as const;
const extraLabels = { cheese: 'Был сыр, в том числе тёртый или в составе?', oil: 'Было масло при готовке или в заправке?' };
const extraFoods: Record<Extra, string[]> = { cheese: ['cheese'], oil: ['oil', 'butter'] };
const extraName = { cheese: 'Сыр', oil: 'Масло' };
let answers: Partial<Record<Extra, Answer>> = {};
function matchesExtra(line: PilotLine, k: Extra) {
  if (line.food) return extraFoods[k].includes(line.food.id);
  if (line.addedFor === k || (line.quick?.length && line.quick.every(id => extraFoods[k].includes(id)))) return true;
  const suggestion = line.suggestion || '';
  return k === 'cheese'
    ? /\bcheese\b|^сыр(?:$|[\s,])/iu.test(suggestion)
    : /\boil\b|\bbutter\b|^масло(?:$|[\s,])/iu.test(suggestion);
}
function detailsConfirmed() {
  return current !== 'photo' || extras.every(k =>
    answers[k] === 'yes' ? lines.some(line => matchesExtra(line, k) && photoReviewReady([line])) : !!answers[k]);
}
const incomplete = () => current === 'photo' && extras.some(k => answers[k] === 'unknown');
const canFinish = () => photoReviewReady(lines) && detailsConfirmed();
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
  ['vegetable oil', { label: 'Масло растительное', quick: ['oil'] }],
  ['olive oil', { label: 'Масло оливковое', quick: ['oil'] }],
  ['oil', { label: 'Масло: уточни вид', quick: ['oil', 'butter'] }],
  ['butter', { label: 'Масло сливочное', quick: ['butter'] }],
  ['сыр', { label: 'Сыр: уточни вид', quick: ['cheese'] }],
  ['cheese', { label: 'Сыр: уточни вид', quick: ['cheese'] }],
  ['mussels', { label: 'Мидии', quick: ['mussels'] }],
]);
const asLine = (item: Suggestion, id: number): PilotLine => {
  const label = typeof item === 'string' ? item : item.name;
  const key = label.toLowerCase().replace(/\s+/g, ' ').trim();
  const hint = hints.get(key);
  if (hint) {
    const grams = typeof item === 'string' ? undefined : item.estimatedGrams;
    const inferredOil = hint.quick.length === 1 && extraFoods.oil.includes(hint.quick[0]);
    if (inferredOil && grams !== undefined && Number.isInteger(grams) && grams > 0 && grams <= 5000) {
      return { id, suggestion: hint.label, quick: hint.quick, suggestedId: hint.quick[0], grams, estimatedGrams: grams, approximate: true };
    }
    return { id, suggestion: hint.label, quick: hint.quick };
  }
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
  finish.disabled = completed || !canFinish();
}
function start(mode: EntryMode, items: Suggestion[], at: number) {
  current = mode;
  started = at;
  completed = false;
  answers = {};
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
  const prefix = !detailsConfirmed() ? 'Пока по указанным продуктам: ' : incomplete() ? 'Неполный расчёт: ' : '';
  const approximate = lines.some(line => line.approximate) ? '≈ ' : '';
  total.textContent = `${prefix}${approximate}${d.kcal} ккал · Б ${d.p} г · Ж ${d.f} г · У ${d.c} г`;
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
function renderDetails() {
  details.hidden = current !== 'photo';
  if (details.hidden) return;
  const title = document.createElement('strong');
  title.textContent = 'Уточнить состав';
  details.replaceChildren(title);
  for (const k of extras) {
    const group = document.createElement('fieldset');
    group.dataset.extra = k;
    const legend = document.createElement('legend');
    legend.textContent = extraLabels[k];
    group.append(legend);
    const buttons = document.createElement('div');
    buttons.className = 'chips';
    const existing = lines.find(line => matchesExtra(line, k));
    const alreadyCounted = lines.some(line => !matchesExtra(line, k) && (line.food?.source === 'recipe' || line.food?.oily || line.food?.category === 'dish'));
    const choose = (answer: Answer) => {
      answers[k] = answer;
      if (answer === 'yes' && !existing && lines.length < 20) {
        lines.push({ id: nextId++, suggestion: extraName[k], quick: extraFoods[k], addedFor: k });
      } else if (answer !== 'yes') {
        lines = lines.filter(line => !matchesExtra(line, k) || (answer === 'unknown' && !line.approximate && photoReviewReady([line])));
      }
      render();
      const row = lines.find(line => matchesExtra(line, k));
      if (answer === 'yes' && row && !photoReviewReady([row])) {
        document.getElementById('photo-row-' + row.id)?.querySelector<HTMLElement>(
          row.food ? 'input[type=number]' : '.chips button, input[type=text]'
        )?.focus();
      } else {
        details.querySelector<HTMLElement>(`[data-extra="${k}"] [aria-pressed="true"]`)?.focus();
      }
    };
    const answersList: [Answer, string][] = [['no', 'Нет'], ['yes', 'Да'], ['unknown', 'Не знаю']];
    if (alreadyCounted || answers[k] === 'included') answersList.push(['included', 'Уже в составе блюда']);
    for (const [answer, label] of answersList) {
      const choice = button(label, () => choose(answer), completed || (answer === 'yes' && !existing && lines.length >= 20));
      choice.setAttribute('aria-pressed', String(answers[k] === answer));
      buttons.append(choice);
    }
    group.append(buttons);
    if (answers[k] === 'yes' || answers[k] === 'included') {
      const hint = document.createElement('p');
      hint.textContent = answers[k] === 'yes'
        ? 'Проверь продукт и вес именно в съеденной порции. Если он уже учтён в карточке блюда, не добавляй отдельно.'
        : 'Отдельная строка не нужна. Если был ещё сыр или масло сверх состава, выбери «Да».';
      group.append(hint);
    }
    details.append(group);
  }
}
function render() {
  rows.replaceChildren();
  for (const line of lines) {
    const box = document.createElement('article');
    box.className = 'item';
    box.id = 'photo-row-' + line.id;
    const heading = document.createElement('strong');
    heading.textContent = line.suggestion ? 'Подсказка: ' + line.suggestion : 'Продукт';
    const choice = document.createElement('p');
    choice.textContent = line.food ? 'Выбрано: ' + line.food.name : 'Выбери продукт';
    const search = document.createElement('input');
    search.type = 'text';
    search.placeholder = 'Поиск в справочнике';
    search.setAttribute('aria-label', 'Поиск в справочнике');
    search.disabled = completed;
    const chips = document.createElement('div');
    chips.className = 'chips';
    const setFood = (food: Food) => {
      const next = choosePhotoReviewFood(line, food);
      if (line.food?.id !== food.id && line.suggestedId !== food.id) next.grams = undefined;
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
    const estimateHint = document.createElement('p');
    estimateHint.className = 'weight-hint';
    const updateEstimateHint = () => {
      estimateHint.hidden = !line.approximate;
      estimateHint.textContent = line.approximate ? '≈, уточните вес' : '';
    };
    updateEstimateHint();
    grams.addEventListener('input', () => {
      line.approximate = undefined;
      updateEstimateHint();
      line.grams = grams.value === '' ? undefined : grams.valueAsNumber;
      totals();
    });
    box.append(heading, choice, search, chips, estimateHint, grams);
    if (current === 'photo' && matchesExtra(line, 'oil') && line.food) {
      const presets = document.createElement('div');
      presets.className = 'chips';
      presets.setAttribute('role', 'group');
      presets.setAttribute('aria-label', 'Примерный вес масла');
      for (const value of oilWeights) {
        const kcal = Math.round(line.food.kcal * value / 100);
        presets.append(button(`≈ ${value} г · ${kcal} ккал`, () => {
          line.grams = value;
          line.approximate = true;
          grams.value = String(value);
          updateEstimateHint();
          totals();
        }, completed));
      }
      box.append(presets);
    }
    box.append(button('Убрать строку', () => {
      lines = lines.filter(x => x !== line);
      render();
    }, completed));
    rows.append(box);
  }
  renderDetails();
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
    const { items }: { items: Suggestion[] } = await res.json();
    if (!items.length) throw new Error('no items');
    status.textContent = 'Черновик готов. Проверь состав и уточни вес.';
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
  if (completed || !canFinish()) return;
  completed = true;
  timings[current] = (performance.now() - started) / 1000;
  const time = new Intl.NumberFormat('ru', { maximumFractionDigits: 1 });
  const summary = (timings.photo !== undefined ? 'По фото: ' + time.format(timings.photo) + ' с. ' : '') +
    (timings.manual !== undefined ? 'Вручную: ' + time.format(timings.manual) + ' с. ' : '');
  result.textContent = summary + (incomplete() ? 'Часть состава не уточнена. ' : '') + 'В дневник ничего не записано.';
  render();
});

const fixture = document.getElementById('fixture');
fixture?.addEventListener('click', () => {
  start('photo', ['egg', 'shrimp', 'сыр'], performance.now());
});

const oilFixture = document.getElementById('oil-fixture');
oilFixture?.addEventListener('click', () => {
  start('photo', ['rice', 'meat', { name: 'vegetable oil', estimatedGrams: 20 }], performance.now());
});
