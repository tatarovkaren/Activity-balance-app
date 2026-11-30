# Справочник продуктов

В Chill «Добавить → Питание», в Basic и Advanced «＋ Продукт» на экране «День» открывают рацион
на выбранную дату (`src/screens/FoodDiary.tsx`). Кнопка «+» у приёма пищи открывает `src/screens/Food.tsx`,
где доступны поиск по названию, штрихкод, фото, создание своего продукта, импорт и ручной ввод КБЖУ.
Выбранные продукты записываются одним приёмом пищи (`provider: 'catalog'`) — той же записью,
что и приём по фото (`DayEntry.photoMeals`), поэтому сложение с ручным вводом и импортом FatSecret
одинаковое (см. `src/core/photo/meals.ts`). На «Дне» у записи пометка «из справочника» и точные цифры
без диапазона.

## Где что

| Файл | Что |
|---|---|
| `src/core/photo/foods.ts` | тип `Food`, 36 продуктов фото-подсчёта (`BASE`), сборка ядра, `FOODS`, `FOOD_BY_ID` |
| `src/core/photo/catalog.ts` | ядро: ~310 строк `[id, ru, en, ккал, Б, Ж, У, источник, {порция, штука, другие названия}]` |
| `src/core/photo/usda.ts`, `usda.gen.ts`, `usda-ru.ts` | база USDA (~6 400 продуктов): отдельный кусок, грузится при открытии «＋ Продукт»; русские названия — переводом частей описания |
| `src/core/photo/search.ts` | поиск RU/EN по началу слова, падежи, жирность цифрами («кефир 2,5»), штрихкод |
| `src/core/photo/custom.ts` | свои продукты, проверка ввода, приём из справочника (`mealFromFoods`) |
| `src/core/photo/off.ts` | Open Food Facts: штрихкод, поиск магазинных товаров по названию (только по кнопке: лимит ~10 поисков в минуту), ответ → свой продукт |
| `src/ui/barcode.ts` | штрихкод со снимка через `BarcodeDetector` браузера |

## Источники

- `usda` — USDA FoodData Central, SR Legacy (общественное достояние). Округлено.
- `ru` — средние значения российских таблиц химического состава.
- `label` — типичная маркировка (молочка по жирности, хлеб, снеки).
- `recipe` — расчёт по типовой домашней рецептуре, ориентир ±15 %.
- `user` — свой продукт пользователя (или куратора, поле `author`).
- `off` — Open Food Facts по штрихкоду. Лицензия ODbL: в приложении подпись источника.

Точные карточки маркировки из пилота:

| ID | Источник КБЖУ |
|---|---|
| `basmati_tilda_dry` | [Tilda, сухой басмати](https://www.tilda.com/products/pure-basmati-rice/) |
| `basmati_tilda_steamed` | [Tilda, готовый басмати с рисовым маслом](https://www.tilda.com/en-ie/products/pure-steamed-basmati-rice/) |
| `selo_zelenoe_tvorog_grain_5` | [«Село Зелёное», творог 5% с сохранённой структурой зерна, 500 г](https://www.selo-zelenoe.ru/catalog/tvorog_s_sohranennoj_strukturoj_zerna_5_pr_500_g/) |

Для справочной карточки `basmati_boiled` КБЖУ сухого басмати разделены на 3 при принятом
выходе 300 г готового риса из 100 г сухого, без масла. Реальный выход зависит от варки.
Карточка помечена «по рецепту». [КБЖУ сухого риса](https://www.tilda.com/products/pure-basmati-rice/) · [Выход при варке](https://www.tilda.com/faqs/).

Open Food Facts: поиск по названию использует [Search-a-licious](https://openfoodfacts.github.io/search-a-licious/users/ref-openapi/), точный поиск — API карточки по штрихкоду. Для добавления из результатов требуются название и все четыре значения КБЖУ.
При неполных данных по штрихкоду открывается ручной ввод с исходным кодом.

Значения внесены вручную. Тест `src/core/photo/catalog.test.ts` проверяет, что ккал сходятся с
Б×4 + Ж×9 + У×4 (до 16 %, у низкокалорийных овощей до 25 %, алкоголь исключён), id уникальные,
у всех есть английское название и источник.

## Добавить продукт в ядро

1. Строка в нужной категории `catalog.ts`; id латиницей, не менять после выпуска (на него ссылаются записи).
2. `npm test` — проверка энергии поймает опечатку.
3. id фото-подсчёта (`PHOTO_FOOD_IDS`) и список на сервере (`supabase/functions/photo-estimate/logic.ts`)
   трогать не нужно: модель видит короткий список и для остального присылает свои цифры на 100 г.

## Свои продукты

`AppData.customFoods` — на устройстве и в резервной копии (слияние по id, побеждает более новая правка).
Поля `author`, `createdAt`, `updatedAt` — задел под синхронизацию с сервером и общий список куратора.
Найденный по штрихкоду продукт сохраняется сюда же и второй раз находится без сети.

## Штрихкод

Цифры вручную работают везде. Снимок распознаётся встроенным `BarcodeDetector` (Chrome/Edge на Android и
компьютере); в Safari на iPhone его нет — там подсказка вписать цифры. В мобильном приложении — сканер
`expo-camera` (после пилота).

## База USDA

`npm run usda -- <sr_legacy.json> <папка foundation csv>` (scripts/build-usda.mjs) пересобирает `usda.gen.ts`
из выгрузок FoodData Central: SR Legacy (2018-04) и Foundation Foods (берётся при одинаковом описании).
Не берём детское питание, фастфуд и рестораны США, блюда коренных народов Аляски и товары марок.
Русские названия — `usda-ru.ts`: первая часть описания (продукт) и уточнения через запятую;
непереведённая часть остаётся по-английски. Пополнить перевод — добавить строку в словарь.
В поиске база USDA ниже ядра при равном совпадении. Для отдельных записей есть
уточнённые русские названия по неизменному FDC ID в `USDA_RU_NAMES`. Они уточняют
состояние, разновидность или способ приготовления и сохраняют исходные КБЖУ.
Источник этих данных — [USDA FoodData Central](https://fdc.nal.usda.gov/api-guide/).

## Классический набор

[Контрольный список и результаты поиска](food-catalog-classic-check.md).

Для точных магазинных позиций КБЖУ относятся к указанному товару. Дата сверки — 30.11.2026.

| Карточка | Источник |
|---|---|
| Молоко Parmalat 1,8% ультрапастеризованное | [«Азбука вкуса», упаковка 1 л](https://av.ru/i/003774) |
| Молоко Parmalat 3,5% ультрапастеризованное | [«Перекрёсток», упаковка 1 л](https://www.perekrestok.ru/cat/114/p/moloko-parmalat-ultrapasterizovannoe-3-5-1l-70709) |
| Бастурма говяжья выдержанная | [ВкусВилл, продукт ООО «Сытный дом»](https://vkusvill.ru/goods/basturma-iz-govyadiny-118486/) |
| Хамон сыровяленый Serrano | [Noel](https://www.noel.es/en/products/serrano-ham/). Углеводы маркированы как <0,5 г на 100 г, в числовом поле используется верхняя граница. |
| Форель слабосолёная, филе | [Перекрёсток, собственное производство](https://www.perekrestok.ru/cat/812/p/file-foreli-slabosolenoe-2023601) |
| Скумбрия холодного копчения | [UFS, продукция VICI](https://ufs.ru/product/skumbriya-kusochki-kholodnogo-kopcheniya-6362) |
| Эмменталь AOP | [Emmentaler AOP Switzerland](https://www.emmentaler.ch/de/ist-kaese-gesund). Углеводы маркированы как <0,1 г на 100 г, в числовом поле используется верхняя граница. |
| Маасдам 45% | [Перекрёсток, продукт «Великие Луки»](https://www.perekrestok.ru/cat/122/p/syr-velikie-luki-maasdam-polutverdyj-45-125g-4264626) |
| Сыр российский 50% | [Перекрёсток, «Зелёная Линия»](https://www.perekrestok.ru/cat/1729/p/syr-rossijskij-narezka-50-zelenaa-linia-150g-3668842) |
| Брынза сербская 40% | [Перекрёсток, продукт Mlekara Šabac](https://www.perekrestok.ru/cat/371/p/syr-mlekara-sabac-serbskaa-brynza-40-230g-4394485) |
| Сулугуни 45% | [Veras, продукт «Умалат»](https://veras.biz/catalog/syry/motsarella-suluguni-ves/syr-suluguni-45-280g-t-f-tm-umalat/) |
| Чечил копчёный | [«Сыроварня»](https://www.syrovarnya.com/catalog/product/38457) |
| Маскарпоне | [Спецификация Lactalis для Galbani 500 г](https://wedl.scanner.popscan.ch/dta.php/vendfiles/wedl/prodspecs/de/390024.pdf) |
| Буррата | [Granarolo](https://www.granarolo.com/brand/granarolo/fresh-cheese/burrata) |
| Медовик бисквитный | [Каталог Белореченского хлебозавода](https://belor.ru/pictures/katalog-hlebnoj-produkcii-6.pdf) |
| Плов с курицей (филе бедра) | [ТТК 6719](https://tekhnolog.com/2021/04/01/plov-s-kuricej-ttk6719/). Рецептурная оценка, 163 ккал на 100 г готового блюда. |

Шашлык из куриного филе остаётся открытым. Опубликованные КБЖУ одного готового
[шашлыка из грудки](https://vkusvill.ru/goods/shashlyk-iz-kurinoy-grudki-368535/)
дают 108 ккал при пересчёте против 140 ккал в карточке. Существующий общий
«Шашлык куриный» не привязан к конкретной части птицы.

## Фрукты, ягоды и сухофрукты

[Контрольный список и результаты](food-catalog-fruit-check.md). Уточнены вид и состояние фруктов, включая сушёные, замороженные и консервированные. Русские названия USDA привязаны к исходным ID. Для запросов кириллицей в английском интерфейсе доступное русское название выводится вторым.

Дата сверки новых карточек — 30.11.2026. Значения магазинных карточек относятся к указанным товарам.

| Карточка | Источник |
|---|---|
| Черника замороженная, Маркет Перекрёсток | [Перекрёсток](https://www.perekrestok.ru/cat/61/p/cernika-bystrozamorozennaa-market-perekrestok-300g-4135309) |
| Брусника замороженная, ВкусВилл | [ВкусВилл](https://vkusvill.ru/goods/brusnika-svezhezamorozhennaya-914/) |
| Облепиха замороженная, ВкусВилл | [ВкусВилл](https://vkusvill.ru/goods/oblepikha-19688/) |
| Клубника замороженная без добавленного сахара | [USDA FoodData Central, SR Legacy, FDC 168173](https://fdc.nal.usda.gov/food-details/168173/nutrients) |
| Хурма королёк свежая | [Перекрёсток](https://www.perekrestok.ru/cat/153/p/hurma-korolek-3022932), сверено с [МЕТРО](https://online.metro-cc.ru/products/hurma-korolek-644608) |

### Свежая черника, брусника и облепиха

Данные на 100 г съедобной части — Livsmedelsverket (Swedish Food Agency), Livsmedelsdatabasen, версия 2026-07-01, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Углеводы приведены без пищевых волокон. По названию ягоды первой показывается свежая карточка. Уточнение «замороженная» или «свежезамороженная» находит замороженный товар.

| Карточка | ккал | Белки, г | Жиры, г | Углеводы, г | Запись Livsmedelsverket |
|---|---:|---:|---:|---:|---|
| Черника свежая (*Vaccinium myrtillus*) | 53 | 0,7 | 0,8 | 9,1 | [555](https://soknaringsinnehall.livsmedelsverket.se/Home/FoodDetailsMeta/555) |
| Брусника свежая (*Vaccinium vitis-idaea*) | 56 | 0,5 | 0,7 | 10,7 | [573](https://soknaringsinnehall.livsmedelsverket.se/Home/FoodDetailsMeta/573) |
| Облепиха свежая (*Hippophae rhamnoides*) | 65 | 1,5 | 3,2 | 5,7 | [4456](https://soknaringsinnehall.livsmedelsverket.se/Home/FoodDetailsMeta/4456) |

### Морепродукты и икра

КБЖУ зависят от вида, способа обработки и заливки. Уточнённые названия USDA привязаны к FDC ID. Для новых позиций КБЖУ взяты из спецификаций, справочников или маркировки конкретного продукта. [Контрольные запросы и источники](food-catalog-seafood-check.md).
