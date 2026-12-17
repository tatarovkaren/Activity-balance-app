# Activity Balance: учёт веса без дневника питания

## Продуктовый контракт
- Независимо от Light/Advanced: «С учётом питания» / «Без учёта питания». Для существующих аккаунтов без явного выбора ничего не меняется. Переключение доступно в Профиле, не требует нового аккаунта или новой анкеты.
- Одна история и одни даты. Смена подрежима меняет только настройку профиля, не переписывает дневник, измерения, калории, старые планы, переписку, права куратора или доступ к отчётам. Дни без калорий не становятся нулями. После переключения обратно ранее записанное питание доступно как раньше.
- На «Дне»: последний вес отдельно от устойчивого тренда, обхват талии и приблизительный % жира по полным одно­дневным замерам, шаги, тренировки и самочувствие. В «Графиках» непрерывная история веса и оценок жира через обе границы переключения. Следить за ним можно и без цели по весу.
- Не выдавать по одному весу оценку суточного расхода, причины перемен, персональные указания изменить калории, дату достижения цели или оценку роста мышц. При недостаточных данных показывать измерения, но не выдумывать выводы.
- Индикатор данных в этом подрежиме должен описывать свежесть и достаточность замеров, а не полноту питания. Не напоминать человеку записывать калории, если он отключил такой учёт; параметры существующих напоминаний хранить и восстановить при возврате. Проверить серверные Telegram/пуши, а не только экран.
- Отдельно проверить «Расход», целевые КБЖУ, подсказки, PNG/PDF, отчёт куратору и недельную сводку, чтобы не осталось выводов о питании текущего дня по старым данным. Исторические отчёты неизменны. Восстановление учёта питания должно вновь применять действующие требования по свежести и полноте, не придумывать пропущенные дни.
- Прогноз по весу — отдельный этап: прокатка по прошлым замерам без доступа к будущему, сравнение с постоянным весом/наивным трендом, проверка покрытия диапазона на разных сценариях. До проверки точности не отображать прогнозную дату или диапазон. Для поддержания безопасный первый шаг — показывать текущий тренд и пользовательский коридор без прогноза.

## Допуск к отдельному превью
1. Базовый прогон чистой актуальной версии до редактирования.
2. В обоих интерфейсах: записать вес, талию, полный набор обхватов и шаги; переключить туда и обратно; обновить страницу и повторить на другом устройстве с синхронизацией. Сопоставить исходные и итоговые записи, графики, ссылки на отчёты и опции аккаунта.
3. Проверить разные комбинации: один замер, редкие записи, выброс, период без питания, возврат к питанию, несовершеннолетний ранее допущенный профиль, потеря сети, бэкап и импорт, старый клиент без новой настройки. Данные для тестов синтетические.
4. QA-02: показать пояснения к Профилю, графикам, прогнозу, справке/ЧаВо Карэну отдельно. Не объединять с выпуском графика шагов.

## Кандидат интерфейса и QA-02
- Селектор доступен только при сборочном флаге `EXPO_PUBLIC_WEIGHT_ONLY_PREVIEW=1` и в демо/локальной сессии. До проверки изолированного облака не включать у облачных пользователей.
- Предложение для ЧаВо: «Как отслеживать вес без дневника питания?» — «В Light и Advanced выберите „Профиль → Мои данные и цели → Способ ведения дневника → Без учёта питания“. На „Дне“ останутся вес, тренд и замеры; расчётный процент жира показывается только по полным замерам одного дня. Калорийные цели, расчёт расхода и прогноз даты скрыты. Прежние записи сохраняются и доступны после возврата к учёту питания». В английском варианте: “Can I track my weight without logging food?” — “In Light or Advanced, choose Profile → My data and goals → Diary tracking → Without food tracking. Day keeps your weight, trend and measurements. Estimated body fat is shown only for complete measurements made on the same day. Calorie targets, energy expenditure and goal-date forecasts are hidden. Previous entries are kept and return when you switch food tracking back on.”
- Это проект текста на согласование. Общий ЧаВо в существующей сборке не заменён. Отдельно сверить сообщения о настройках уведомлений, калорийной оценке, исторических отчётах и сопоставимости тренда.
- Для облачного включения: проверить обмен профилем и защиту от записи старого кэша на синтетической базе; проверить клиента и куратора после отправки нового отчёта с ранее заполненным питанием. В отчётах куратора остаётся необходимым явно различать «учёт выключен на момент отправки» и «нет данных»; это не обеспечивает уже существующая пустая планка.

### Candidate for review: reports, notifications and cloud
- RU: «В этом отчёте не будет питания, даже если за этот день уже есть записи о еде». У куратора: «Отчёт без данных о питании». В уведомлениях: «Напоминание о питании приостановлено. Его настройка сохранится при смене режима».
- EN: “This report excludes nutrition, even if food was already logged for this day.” For the coach: “Report without nutrition data.” For notifications: “The food reminder is paused. Its setting is kept when you switch modes.”
- Switching does not change diary records, former reports or a curator's standing sharing permissions. Sending again updates the selected day's report version, with nutrition included only if both the mode and sharing allow it. A no-food version omits calories, macros, meal photos and energy balance; measurements and activity remain subject to sharing.
- The server pauses only the food diary reminder. The saved preference and time remain intact; morning weigh-in and report/comment notifications are independent. Weekly Telegram summary omits food, expenditure and energy-based goal date in Without food mode. Actual Android delivery requires separate verification.
- The app selector remains demo/local only; production and shared cloud migration remain gated. Before applying to a new environment, regenerate `supabase/setup.sql` using `npm run db:setup`: its checked-in baseline predates other required migrations.

Run the isolated PostgreSQL acceptance check from the repository root: `NODE_PATH=/path/to/node_modules node scripts/qa-without-food-db.cjs` using `@electric-sql/pglite`. Takes no credentials and connects to no external service.
