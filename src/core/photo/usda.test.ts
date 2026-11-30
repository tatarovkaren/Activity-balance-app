import { describe, expect, it } from 'vitest';
import { loadUsda, parseUsda, usdaFoods } from './usda';
import { USDA_ROWS } from './usda.gen';
import { ruFromUsda } from './usda-ru';
import { FOODS } from './foods';
import { searchFoods, searchWords } from './search';

const usda = parseUsda(USDA_ROWS);
const all = [...FOODS, ...usda];
const ids = (q: string) => searchFoods(q, all, 10).map((h) => h.food.id);

describe('база USDA', () => {
  it('6 000+ продуктов, id уникальные и не пересекаются с ядром', () => {
    expect(usda.length).toBeGreaterThan(6000);
    const set = new Set(all.map((f) => f.id));
    expect(set.size).toBe(all.length);
    for (const f of usda) {
      expect(f.source).toBe('usda');
      expect(f.p + f.f + f.c, f.nameEn).toBeLessThanOrEqual(101);
    }
  });

  it('у большинства продуктов ккал сходятся с БЖУ (данные разобраны без сдвига колонок)', () => {
    const ok = usda.filter((f) => f.kcal < 40 || Math.abs(f.kcal - (f.p * 4 + f.f * 9 + f.c * 4)) / f.kcal < 0.2);
    expect(ok.length / usda.length).toBeGreaterThan(0.9);
  });

  it('марки и детское питание не попали', () => {
    expect(usda.some((f) => /KELLOGG|McDONALD|pillsbury|oscar mayer/i.test(f.nameEn || ''))).toBe(false);
    expect(usda.some((f) => /^Babyfood/i.test(f.nameEn || ''))).toBe(false);
  });

  it('русское название из описания, непереведённое остаётся как есть', () => {
    expect(ruFromUsda('Beef, ground, raw')).toBe('Говядина, фарш, сырой');
    expect(ruFromUsda('Blueberries, canned, unknown part')).toBe('Голубика, консервированный, unknown part');
    expect(ruFromUsda('Abiyuch, raw')).toBeNull();
    const tr = usda.filter((f) => f.name !== f.nameEn).length;
    expect(tr / usda.length).toBeGreaterThan(0.9);
  });

  it('поиск: ядро выше USDA, по-русски и по-английски находится база', () => {
    expect(ids('гречка')[0]).toBe('buckwheat');
    expect(ids('говядина фарш').some((id) => id.startsWith('usda_'))).toBe(true);
    expect(ids('quinoa').length).toBeGreaterThan(1);
    expect(ids('брюссельская капуста').some((id) => id.startsWith('usda_'))).toBe(true);
  });

  it('по запросу «морс» находит напитки, а по «морск» — морепродукты', () => {
    const drinks = searchFoods('морс', all, 30).map(({ food }) => food);
    expect(drinks[0]?.name).toBe('Морс');
    expect(drinks.every((food) => searchWords(food.name).includes('морс'))).toBe(true);
    expect(ids('морск коктейль')[0]).toBe('seafood_mix_fishmore');
  });

  it('загрузка отдельным куском — один раз', async () => {
    const a = await loadUsda();
    const b = await loadUsda();
    expect(a).toBe(b);
    expect(usdaFoods().length).toBe(usda.length);
  });

  it('находит продукты из контрольных запросов и отличает общий продукт от марки', () => {
    expect(ids('яичный желток')).toContain('usda_172184');
    expect(ids('желток').every(id => all.find(food => food.id === id)?.name.includes('желток'))).toBe(true);
    expect(ids('фейхоа')[0]).toBe('usda_168176');
    expect(ids('говяжья голяшка').slice(0, 3)).toEqual(expect.arrayContaining(['usda_169441', 'usda_169442']));
    expect(ids('овсяные хлопья сухие')[0]).toBe('oats_dry');
    expect(ids('рис басмати')).toEqual(expect.arrayContaining(['basmati_tilda_dry', 'basmati_tilda_steamed']));
    expect(ids('творог село зеленое')[0]).toBe('selo_zelenoe_tvorog_grain_5');
    expect(ids('4607064311774')).toEqual(['selo_zelenoe_tvorog_grain_5']);
    expect(ids('желток Окское')).toEqual([]);
  });

  it.each([
    ['желток', 'usda_172184'],
    ['желток яичный', 'usda_172184'],
    ['яичный белок', 'usda_172183'],
    ['желток сушёный', 'usda_329716'],
    ['гречка варёная', 'buckwheat'],
    ['гречневая каша на воде', 'buckwheat'],
    ['рис басмати вареный', 'basmati_boiled'],
    ['рис басмати без масла', 'basmati_boiled'],
    ['рис басмати сухой', 'basmati_tilda_dry'],
    ['мясо мидий', 'mussels'],
    ['креветки варёно-мороженые в панцире', 'shrimp_northern_shell_agama'],
    ['креветки варено-мороженые очищенные', 'shrimp_peeled_cooked_novomar'],
    ['кальмар сушёный', 'squid_dried_aland'],
    ['мидии копчёные', 'mussels_smoked_oil'],
    ['икра мойвы в соусе', 'caviar_capelin_white_sauce_santa_bremor'],
    ['овсяная каша на молоке', 'oats_milk'],
    ['перловка сухая', 'usda_170284'],
    ['перловая каша на воде', 'barley'],
    ['топинамбур сырой', 'usda_169236'],
    ['кабачок отварной', 'usda_169292'],
    ['говяжья голяшка тушёная', 'usda_169442'],
    ['бастурма говяжья', 'basturma_label'],
    ['скумбрия холодного копчения', 'mackerel_cold_smoked_label'],
    ['эдам', 'usda_173419'],
    ['сыр бри', 'usda_172177'],
    ['сыр камамбер', 'usda_172178'],
    ['молоко пармалат 3.5%', 'milk_parmalat_35'],
    ['пармалат 1.8%', 'milk_parmalat_18'],
    ['Parmalat 3,5%', 'milk_parmalat_35'],
    ['молоко Parmalat 1,8%', 'milk_parmalat_18'],
    ['брынза', 'brynza_label'],
    ['торт медовик', 'medovik_label'],
    ['плов с курицей', 'plov_chicken_thigh'],
  ])('возвращает нужное состояние продукта первым для «%s»', (query, id) => {
    expect(ids(query)[0]).toBe(id);
  });

  it.each([
    ['маракуйя', 'usda_169108'],
    ['помело', 'usda_167754'],
    ['хурма', 'persimmon'],
    ['хурма королек', 'persimmon_korolek'],
    ['хурма сушёная', 'usda_169942'],
    ['черника', 'bilberry_fresh'],
    ['брусника', 'lingonberry_fresh'],
    ['облепиха', 'sea_buckthorn_fresh'],
    ['финики меджул', 'usda_168191'],
    ['клубника замороженная с сахаром', 'usda_168174'],
    ['клубника замороженная без сахара', 'strawberry_frozen_unsweetened'],
  ])('находит первым нужный фрукт или ягоду для «%s»', (query, id) => {
    expect(ids(query)[0]).toBe(id);
  });

  it.each([
    ['черника', 'bilberry_fresh', 'bilberry_frozen_market'],
    ['брусника', 'lingonberry_fresh', 'lingonberry_frozen_vkusvill'],
    ['облепиха', 'sea_buckthorn_fresh', 'sea_buckthorn_frozen_vkusvill'],
  ])('по запросу «%s» различает свежие и замороженные ягоды', (name, fresh, frozen) => {
    expect(ids(`${name} свежая`)).toEqual([fresh]);
    expect(ids(`${name} сырая`)).toEqual([fresh]);
    expect(ids(`${name} замороженная`)).toEqual([frozen]);
    expect(ids(`${name} свежезамороженная`)).toEqual([frozen]);
  });

  it('различает виды ягод, нектарин и персик, заморозку с сахаром и без него', () => {
    expect(ids('брусника')).not.toContain('cranberry');
    expect(ids('черника')).not.toContain('blueberry');
    expect(ids('нектарин')).not.toContain('peach');
    expect(ids('клубника замороженная с сахаром')).not.toContain('strawberry_frozen_unsweetened');
    expect(ids('клубника замороженная без сахара')).not.toContain('usda_168174');
  });

  it('сохраняет ограничения по маслу, состоянию и бренду', () => {
    expect(ids('гречка с маслом')).not.toContain('buckwheat');
    expect(ids('мясо мидий сырое')).not.toContain('mussels');
    expect(ids('рис басмати Tilda')).not.toContain('basmati_boiled');
    expect(ids('рис басмати без масла')).not.toContain('basmati_tilda_steamed');
    expect(ruFromUsda('Persimmons, native, raw')).toBe('Хурма виргинская, сырой');
    expect(ids('рис басмати тильда')).toEqual(expect.arrayContaining(['basmati_tilda_dry', 'basmati_tilda_steamed']));
    expect(ids('куриная грудка запечённая').slice(0, 3)).toEqual(expect.arrayContaining(['usda_171477', 'usda_171075']));
  });
});
