// «Что нового» в Профиль → «О приложении». Новая запись — сверху.
// Правило (docs/versioning.md): PR, который поднимает версию в package.json, добавляет сюда запись
// с тем же номером — 1–3 коротких пункта на каждом языке, словами пользователя, без названий из кода.
// Тест src/about/about.test.ts проверяет, что верхняя запись совпадает с версией приложения.

import type { Lang } from '../core/types';

export type ChangelogEntry = { v: string } & Record<Lang, string[]>;

export const CHANGELOG: ChangelogEntry[] = [
  {
    v: '0.80.9',
    ru: ['В кабинете куратора фильтры над отчётами, а сводка клиентов на широком экране в две строки рядом с «Мой дневник».',
      'Карточка клиента закреплена сверху: переписка и комментарий к отчёту всегда под рукой. Архив открывается из переписки.',
      'В отчёте компактнее сводка и удобнее пояснения; кнопки на графиках разделены отступом.'],
    en: ['Client filters sit above reports, and on wide screens the client summary uses two lines next to My log.',
      'The pinned client card keeps Messages and Comment on report in reach. The archive opens from Messages.',
      'Report summaries are more compact, help is easier to find, and chart controls have more space.'],
  },
  {
    v: '0.80.8',
    ru: ['Повторное нажатие на активную вкладку «День», «Расход», «Графики» или «Профиль» возвращает к верху экрана.'],
    en: ['Tap the active Day, Expenditure, Charts or Profile tab again to scroll to the top.'],
  },
  {
    v: '0.80.7',
    ru: ['В Light и Advanced архив теперь внутри «Переписки». После завершения сопровождения через ту же кнопку можно перечитать старые сообщения.'],
    en: ['In Light and Advanced, the archive is now inside Messages. After coaching ends, use the same button to read your past messages.'],
  },
  {
    v: '0.80.6',
    ru: ['На вкладке «Графики» кнопки периода и показателей больше не соприкасаются.'],
    en: ['On Charts, there is now a gap between the period and metric buttons.'],
  },
  {
    v: '0.80.5',
    ru: ['На «Дне» и в «Графиках» дата выбранной точки теперь выглядит как сиреневая кнопка. Нажатие убирает курсор, не меняя период.'],
    en: ['On Day and Charts, the selected point date now appears as a lilac button. Tap it to clear the cursor without changing the date range.'],
  },
  {
    v: '0.80.4',
    ru: ['В Light и Advanced на вкладке «Графики» появился график шагов по дням. Янтарная линия показывает медиану за выбранный период; её видно и в PNG/PDF.', 'На вкладке «День» стрелки выбора даты выровнены с иконкой календаря.'],
    en: ['In Light and Advanced, Charts now shows daily steps. The amber line shows the median for the selected period and is included in PNG/PDF exports.', 'On Day, the date arrows align with the calendar icon.'],
  },
  {
    v: '0.80.3',
    ru: ['В Light и Advanced можно заполнять дневник заранее. Рядом с календарём появится отметка «Черновик». Отправить отчёт куратору можно с выбранного дня.', 'Чтобы вернуться к сегодняшнему дню, нажмите на сиреневую кнопку с датой.'],
    en: ['In Light and Advanced, you can fill in future days. A Draft label appears beside the calendar. You can send the report to your coach once that day arrives.', 'Tap the lilac date button to return to today.'],
  },
  {
    v: '0.80.2',
    ru: ['В Light и Advanced карточка достоверности больше не перекрывает кнопку «Переписка» при крупном шрифте.'],
    en: ['In Light and Advanced, the data reliability card no longer overlaps the chat button at larger text sizes.'],
  },
  {
    v: '0.80.1',
    ru: ['На графике веса и жира цель и прогноз теперь слева, выбор периода справа. Пояснения открываются по кнопке «i» у заголовка.', 'Кнопки «i» получили единый сиреневый фон. Стрелки выбора дня выровнены по высоте календаря.'],
    en: ['The weight and body fat chart shows your goal and forecast on the left and periods on the right. Tap the i button by the title for details.', 'Info buttons now share a lilac background. Day arrows match the calendar button height.'],
  },
  {
    v: '0.80.0',
    ru: ['В Light, Advanced и демо у кнопок теперь полупрозрачный сиреневый фон. Выбранные варианты выделены ярче.', 'В «Ответах куратора» проведите влево по комментарию с кнопкой «Ответить», чтобы открыть ответ с цитатой.'],
    en: ['Buttons now have a translucent lilac background in Light, Advanced and demo mode. Selected options have a stronger tint.', 'In Coach replies, swipe left on a comment with a Reply button to quote it.'],
  },
  {
    v: '0.79.0',
    ru: ['В переписке проведите влево по сообщению с кнопкой «Ответить», чтобы открыть ответ с цитатой. На поддерживаемых устройствах свайп сопровождается короткой вибрацией.', 'В Advanced на вкладке «День» кнопка i у «Питание · КБЖУ» открывает всплывающее пояснение, не сдвигая экран.'],
    en: ['In Messages, swipe left on a message with a Reply button to open a quoted reply. On supported devices, a short vibration confirms the swipe.', 'In Advanced mode on Day, the i button next to Nutrition · Macros opens a pop-up without shifting the page.'],
  },
  {
    v: '0.78.1',
    ru: ['В кабинете куратора кнопки i открывают всплывающие пояснения без прокрутки страницы.', 'Переписка и архив открываются на последних сообщениях. Новое сообщение не мешает чтению истории.', 'Кнопка «Переписка» на «Дне» доступна при действующей связи с куратором, даже если дневник не загрузился.'],
    en: ['In the coach workspace, the i buttons open pop-up explanations without scrolling the page.', 'Conversations and their archive open at the latest messages. New messages do not interrupt reading earlier ones.', 'Messages on Day remains available with an active coach link even if the diary fails to load.'],
  },
  {
    v: '0.78.0',
    ru: ['В «Расходе» и «Графиках» кнопка i открывает анимированную подсказку, как на вкладке «День».', 'Кабинет куратора загружает подробности только для выбранного клиента. В переписке сначала показываются последние 40 сообщений.', 'Справка и Wiki загружаются при открытии. Дневник реже перезаписывает локальную копию при синхронизации.'],
    en: ['On Expenditure and Charts, the i button opens the same animated help as on Day.', 'The coach workspace loads details for the selected client. Conversations initially show the latest 40 messages.', 'Help and Wiki load when opened. The diary avoids redundant local saves during sync.'],
  },
  {
    v: '0.77.0',
    ru: ['Обновите приложение на всех устройствах. Если на телефоне изменить вес, а на планшете — шаги за тот же день, сохранятся обе правки.', 'Если одно и то же поле изменили по-разному, можно выбрать, какое значение оставить.', 'Длинные дневники загружаются по частям. При обрыве связи сохраняется предыдущая копия.'],
    en: ['Update the app on all devices. If you edit weight on your phone and steps on your tablet for the same day, both changes are kept.', 'If the same field was changed differently, you can choose which value to keep.', 'Long diaries load in pages. If the connection drops, your previous copy is kept.'],
  },
  {
    v: '0.76.0',
    ru: ['История переписки и одно поле ответа за выбранный день. Добавляйте эмодзи в черновик; куратору доступны быстрые фразы.', 'Черновики авторизованных пользователей сохраняются на этом устройстве.'],
    en: ['Conversation history and a single reply field for the selected day. Insert emoji in drafts; coaches can also use quick phrases.', 'Drafts for signed-in users are kept on this device.'],
  },
  {
    v: '0.75.2',
    ru: ['На графике процента жира длинные промежутки между замерами показаны пунктиром. Пропущенные значения не подставляются.'],
    en: ['The body fat chart uses dashed lines for long gaps between measurements without filling in missing values.'],
  },
  {
    v: '0.75.1',
    ru: ['Итог дня в Light и Advanced подводится в 23:59 по местному времени. Закрывать день вручную не нужно; отчёт куратору можно отправить раньше.', 'На вкладке «Графики» дата выбранной точки теперь в заголовке. Нажмите на неё, чтобы убрать курсор.'],
    en: ['Light and Advanced score the day at 23:59 local time. There is no manual close button, and you can still send a coach report earlier.', 'On Charts, tap the selected date in the heading to clear the cursor.'],
  },
  {
    v: '0.75.0',
    ru: ['Напоминание о взвешивании можно настроить на разное время по будням и выходным.'],
    en: ['Set different weigh-in reminder times for weekdays and weekends.'],
  },
  {
    v: '0.74.0',
    ru: ['Графики выгружаются в фирменном оформлении Activity Balance в PNG и PDF.', 'Кнопка i в карточке достоверности открывает пояснение поверх экрана без прокрутки.'],
    en: ['Export charts as PNG or PDF with Activity Balance branding.', 'Tap i on the data reliability card to open the explanation without scrolling.'],
  },
  {
    v: '0.73.0',
    ru: ['На вкладке «Расход» можно отдельно вернуть вес и питание в расчёт, не меняя записи дневника.', 'На графике веса виден диапазон прогноза, если данных достаточно для его расчёта.', 'Для цели «Поддержание» можно задать свой коридор веса. Цель и калорийная планка сами не меняются.'],
    en: ['In Expenditure, include weight and nutrition in calculations separately without editing diary entries.', 'The weight chart shows the forecast range when the data supports one.', 'Set your own weight range for maintenance. Your goal and calorie target do not change automatically.'],
  },
  {
    v: '0.72.0',
    ru: ['При цели «Набор» на вкладке «День» появилась динамика веса и расчётного состава тела. В Advanced и кабинете куратора доступны график и подробности.', 'При недостатке замеров вывод о составе не показывается. Калорийная планка не меняется.'],
    en: ['With a weight gain goal, Day now shows weight and estimated body composition trends. Advanced and the coach dashboard add a chart and details.', 'Composition estimates are hidden when measurements are insufficient. Calorie targets are unchanged.'],
  },
  {
    v: '0.71.1',
    ru: ['В Профиле можно задать больше семи тренировок в неделю. Счётчик в дневнике работает как прежде.', 'Стартовая анкета поясняет: умеренный темп снижения по умолчанию — 0,5% массы тела в неделю. Темп можно изменить в Профиле.'],
    en: ['Set a weekly workout goal above seven in Profile. The diary counter still works as before.', 'The start form explains the default moderate weight-loss pace: 0.5% of body weight per week. You can change the pace in Profile.'],
  },
  {
    v: '0.71.0',
    ru: ['При первом входе обязательная анкета и понятная стартовая планка. Без аккаунта доступно только демо без сохранения.', 'Блок достоверности стал компактнее. Пояснения в приложении и ЧаВо обновлены.', 'Кабинет куратора показывает планку из отчёта или объясняет, каких данных не хватает.'],
    en: ['First sign-in now requires a short form and explains the starting target. Without an account, only the demo is available and changes are not saved.', 'The data reliability card is more compact. In-app help and the FAQ have been updated.', 'The coach dashboard shows the target from the report or explains which data is missing.'],
  },
  {
    v: '0.70.5',
    ru: ['Переписка с куратором теперь в одном окне, с датой и временем отправки каждого сообщения.', 'Недельные подсказки учитывают движение к цели и реже повторяются.'],
    en: ['Coach conversations now use one dialog with a send timestamp on each message.', 'Weekly tips reflect progress toward the goal and repeat less often.'],
  },
  {
    v: '0.70.4',
    ru: ['После успешного импорта или обновления данных FatSecret приложение возвращает на вкладку «День».'],
    en: ['After a successful FatSecret import or refresh, the app returns to the Day tab.'],
  },
  {
    v: '0.70.3',
    ru: ['В Продвинутом режиме все способы ввода питания теперь под одной кнопкой «Добавить еду» в карточке «Питание · КБЖУ».'],
    en: ['In Advanced, all food entry options now open from one Add Food button in the Nutrition card.'],
  },
  {
    v: '0.70.2',
    ru: [
      'Когда тренд веса достигает цели, можно посмотреть планку поддержания и подтвердить переход.',
      'После длительного перерыва дневник подсказывает, какие записи помогут восстановить прогноз.',
    ],
    en: [
      'When your weight trend reaches your goal, preview the maintenance target and confirm the switch.',
      'After a long break, the diary explains what to log to restore your forecast.',
    ],
  },
  {
    v: '0.70.1',
    ru: ['Карточка достоверности показывает заполненность за 28 дней в Лайте, Продвинутом и отчёте клиента у куратора.'],
    en: ['The reliability card shows 28 days of diary coverage in Light, Advanced, and the client report in the coach workspace.'],
  },
  {
    v: '0.70.0',
    ru: [
      'Достоверность расхода учитывает полноту, регулярность и свежесть дневника. При слабых данных приложение удерживает последнюю надёжную планку.',
      'История принятых планок доступна в профиле. Повторный пересчёт с теми же параметрами не добавляет дубли.',
      'В Лайте можно записать шаги кардио. Периоды графиков видны сразу, а кабинет куратора адаптирован для широких экранов.',
    ],
    en: [
      'Expenditure confidence now accounts for diary completeness, regularity, and recency. When data is sparse, the last reliable target stays in place.',
      'Saved targets are available in Profile. Recalculating with the same settings does not create duplicate entries.',
      'Log cardio steps in Light, choose chart periods directly, and use the wide-screen coach workspace.',
    ],
  },
  {
    v: '0.69.8',
    ru: ['На вкладке «День» убран логотип перед названием Activity Balance в Light и Advanced.'],
    en: ['Removed the logo next to the Activity Balance title on the Day tab in Light and Advanced.'],
  },
  {
    v: '0.69.7',
    ru: ['Кнопка «Сообщения куратора» остаётся в Light и Advanced после прочтения. Прочитанные комментарии можно открыть снова и ответить.'],
    en: ['Coach messages stay accessible after reading in Light and Advanced. Reopen a previous comment to read it again or reply.'],
  },
  {
    v: '0.69.6',
    ru: ['Исправлено повторное подключение FatSecret после возврата в приложение.', 'В настройках FatSecret можно выбрать период импорта без отключения аккаунта.'],
    en: ['Fixed FatSecret reconnect when returning to the app.', 'Choose an import date range in FatSecret settings without disconnecting your account.'],
  },
  {
    v: '0.69.5',
    ru: ['На вкладке «День» слева от названия Activity Balance появился фирменный логотип в Light и Advanced.'],
    en: ['The Day tab now shows the Activity Balance logo before the app name in Light and Advanced.'],
  },
  {
    v: '0.69.4',
    ru: ['В Light и Advanced у значка связи снова объёмные залитые стрелки прежней формы, только чуть уже.'],
    en: ['The connection badge in Light and Advanced brings back the original filled arrows, now slightly narrower.'],
  },
  {
    v: '0.69.3',
    ru: [
      'В Light и Advanced кнопка «Отчёт картинкой» предлагает подробный PNG или квадратный отчёт для соцсетей без имени и комментария. Оба в тёмной палитре с логотипом Activity Balance.',
      'Значок связи теперь вровень с плашкой режима, а стрелки стали тоньше и более плоскими.',
    ],
    en: [
      'In Light and Advanced, Report as image offers a detailed PNG or a square social image without your name or notes. Both use the dark palette and Activity Balance logo.',
      'The connection badge now matches the mode badge in height, with thinner, flatter arrows.',
    ],
  },
  {
    v: '0.69.2',
    ru: [
      'Если синхронизация не удалась, откройте значок связи и нажмите «Повторить синхронизацию». Перезагружать приложение не нужно.',
      'В Light отметку «Необычный день» можно выбрать в окне «Самочувствие», как в Advanced.',
    ],
    en: [
      'If sync fails, tap the connection icon, then Retry sync. No need to reload the app.',
      'In Light, you can now mark an unusual day in Wellbeing, just as in Advanced.',
    ],
  },
  {
    v: '0.69.1',
    ru: ['В Light и Advanced текст на фиолетовой кнопке «Отчёт куратору» красный до отправки и зелёный после подтверждения за выбранный день.'],
    en: ['In Light and Advanced, the purple Report to coach button has red text before sending and green text once the selected day’s report is confirmed.'],
  },
  {
    v: '0.69.0',
    ru: [
      'В веб-приложении системное «Назад» сначала закрывает окно, затем возвращает на предыдущий экран. Выбранный день не сбрасывается.',
      'На комментарий куратора можно ответить прямо из дневника. Куратор увидит ответ под своим сообщением за нужный день.',
      'Если свернуть поле ответа, текст остаётся в черновике, пока приложение открыто.',
    ],
    en: [
      'In the web app, system Back closes the open dialog first, then returns to the previous screen without resetting the diary date.',
      'Reply to a specific coach comment from your diary. Your coach sees the reply below the original comment for that day.',
      'Collapsing the reply field keeps the draft while the app is open.',
    ],
  },
  {
    v: '0.68.0',
    ru: [
      '«Фото блюда · BETA» открывается прямо из окна питания в Light и Advanced.',
      'Проверьте продукты и граммы перед сохранением. Примерный вес отмечен знаком ≈; КБЖУ рассчитывается по справочнику.',
      'Фотолаб доступен в ручном и демонстрационном режимах. Демо не распознаёт фото.',
    ],
    en: [
      'Open Meal photo · BETA directly from the food dialog in Light and Advanced.',
      'Review foods and weights before saving. Estimated weights are marked ≈, and nutrition comes from the food catalog.',
      'PhotoLab offers manual entry and a demo. The demo does not recognize photos.',
    ],
  },
  {
    v: '0.67.1',
    ru: ['На графике веса и процента жира нажмите на дату справа вверху, чтобы снять выделение точки. Период графика и день дневника не меняются.'],
    en: ['On the weight and body fat chart, tap the selected date in the top right to clear the selection. The chart period and diary day stay the same.'],
  },
  {
    v: '0.67.0',
    ru: [
      'Обновили вкладку «День» в Light и Advanced: компактная шапка, возврат на сегодня по нажатию на дату, кнопки куратора в одном ряду.',
      'График веса и процента жира сразу виден. Дата выбранной точки показывается в верхнем правом углу, а периоды переключаются под графиком.',
      'В Light четыре кнопки дневного ввода и блок «Прогресс и рекомендации». Шаги и тренировки можно внести в одном окне.',
    ],
    en: [
      'Updated Day in Light and Advanced: a compact header, tap the date to return to today, and coach buttons side by side.',
      'The weight and body fat chart is always visible. The selected date appears in the top-right corner, and period controls sit below the chart.',
      'Light has four daily logging buttons and a Progress & recommendations block. Log steps and workouts in one dialog.',
    ],
  },
  {
    v: '0.66.2',
    ru: ['Обновили «Помощь и ЧаВо» в Профиле. Инструкции для Лайта и Продвинутого теперь учитывают общий фудтрекер, отчёты и ответы куратора, работу без связи и уведомления.'],
    en: ['Updated Help and FAQ in Profile. The guides for Light and Advanced now cover the shared food tracker, coach reports and replies, offline logging and notifications.'],
  },
  {
    v: '0.66.1',
    ru: ['На вкладке «День» нажмите на иконку связи: статус откроется прямо под ней. Чтобы закрыть окно, нажмите в любом месте. Работает в Лайте и Продвинутом.'],
    en: ['On Day, tap the connection icon to see the status just below it. Tap anywhere to dismiss. Available in Light and Advanced.'],
  },
  {
    v: '0.66.0',
    ru: ['Переходы между вкладками и режимами стали плавнее. Меню, индикаторы и архив отчётов меняются мягче. Кнопка кабинета куратора не пропадает при смене режима. Настройка уменьшенного движения устройства соблюдается.'],
    en: ['Tabs and diary modes transition more smoothly. Menus, progress bars and the report archive animate gently. The coach dashboard button stays visible when switching modes. Reduced motion preferences are respected.'],
  },
  {
    v: '0.65.2',
    ru: ['Полоска шагов заполняется прямо при вводе. Кнопка «Отчёт куратору» снова компактная в Лайте и Продвинутом.'],
    en: ['The steps bar updates as you type. The Report to coach button is compact again in Light and Advanced.'],
  },
  {
    v: '0.65.1',
    ru: ['В кабинете куратора на телефоне снова можно прокручивать список клиентов и архив отчётов свайпом.'],
    en: ['On phones, you can swipe to scroll through the coach dashboard client list and report archive again.'],
  },
  {
    v: '0.65.0',
    ru: [
      'Лайт и Продвинутый одинаково подтверждают отправку отчёта за выбранную дату и показывают статус. Нижнее меню стало полупрозрачным, а диалоги открываются плавнее.',
      'Последний приём пищи можно повторить из меню питания и поправить порции. По точкам графика веса и процента жира можно переходить стрелками.',
      'В кабинете куратора новые отчёты остаются сверху, а просмотренные собраны в сворачиваемый архив по месяцам.',
    ],
    en: [
      'Light and Advanced now confirm the report date and show its sending status. The bottom tabs are translucent, and dialogs open more smoothly.',
      'Repeat your last meal from the nutrition menu and adjust portions. Use the arrows to move between points on the weight and body fat chart.',
      'New reports stay at the top of the coach dashboard. Reviewed reports are grouped into a collapsible monthly archive.',
    ],
  },
  {
    v: '0.64.3',
    ru: ['В Продвинутом «Отчёт за день» снова внизу вкладки «День», под комментарием и самочувствием.', 'В Лайте у тренировки теперь два поля: средний и максимальный пульс.'],
    en: ['In Advanced, the daily report is back at the bottom of Day, below comments and wellbeing.', 'In Light, workouts now have fields for both average and maximum heart rate.'],
  },
  {
    v: '0.64.2',
    ru: ['Отчёт куратору в Лайте и Продвинутом показывает цели КБЖУ на дату отчёта. Ранние записи дневника остаются закрытыми.'],
    en: ['Coach reports from Light and Advanced show the nutrition goals for the report date. Earlier diary entries remain private.'],
  },
  {
    v: '0.64.1',
    ru: ['В Лайте оценку самочувствия можно выбрать кнопкой от 1 до 10, как в Продвинутом.'],
    en: ['In Light, choose your wellbeing score with the same 1–10 buttons as in Advanced.'],
  },
  {
    v: '0.64.0',
    ru: ['Можно включить системные пуши о новых отчётах и комментариях куратора: Профиль → Уведомления → Пуш в этом браузере. Нажатие открывает нужный отчёт или комментарий.'],
    en: ['Turn on system notifications for new reports and coach replies in Profile → Notifications → Push in this browser. Tap a notification to open the relevant report or reply.'],
  },
  {
    v: '0.63.1',
    ru: ['Лайт и Продвинутый одинаково проверяют вес и шаги: 20–400 кг и 0–200 000 шагов. Если значение не подходит, приложение покажет подсказку и оставит прежнюю запись.'],
    en: ['Light and Advanced now use the same limits for weight and steps: 20–400 kg and 0–200,000 steps. Invalid input shows a hint and keeps the previous entry.'],
  },
  {
    v: '0.63.0',
    ru: ['В Лайте и Продвинутом кнопки «Добавить еду» и «Питание» ведут в одно меню: фудтрекер, FatSecret, CSV и ручной ввод КБЖУ. FS и FS CSV стоят в один ряд.', 'В фудтрекере нажмите «Повторить» рядом с приёмом пищи, выберите прошлый приём и проверьте порции перед сохранением. Исходная запись не меняется.'],
    en: ['In Light and Advanced, Add food and the Nutrition section open the same menu for the food tracker, FatSecret, CSV and manual nutrition entry. FS and FS CSV sit side by side.', 'In the food tracker, tap Repeat next to a meal, pick a past meal and check portions before saving. The original entry stays unchanged.'],
  },
  {
    v: '0.62.1',
    ru: ['На вкладке «День» кнопка «Отчёт куратору» в Лайте теперь того же цвета, что в Продвинутом.'],
    en: ['On Day, the Report to coach button in Light now uses the same color as in Advanced.'],
  },
  {
    v: '0.62.0',
    ru: ["Новые пользователи сразу начинают в Лайте. Если был выбран Базовый, дневник откроется в Лайте без потери записей и целей. Продвинутый по-прежнему доступен.","На вкладке «День» стрелки рядом с режимом зелёные, когда сервер отвечает, и красные без связи.","Исправлено сохранение офлайн: быстрый перезапуск после ввода больше не разъединяет запись и очередь отправки. Если устройство не смогло сохранить запись, появится предупреждение."],
    en: ["New users start in Light. If you used Basic, your diary now opens in Light with your entries and goals intact. Advanced is still available.","On Day, the arrows next to the mode badge are green when the server responds and red when it does not.","Offline diary entries are saved together with their sync status, so a quick reload does not separate them. The app warns you if device storage fails."],
  },
  {
    v: '0.61.0',
    ru: ['В Лайте формы питания, тренировки и самочувствия раскрываются из нажатой кнопки и сворачиваются обратно.', 'Окно ответа куратора так же открывается из плашки и возвращается в неё во всех режимах.'],
    en: ['In Light, the Food, Workout and Wellbeing forms expand from their buttons and collapse back into them.', 'The coach reply window animates from and back to its notification in every mode.'],
  },
  {
    v: '0.60.0',
    ru: ['На вкладке «День» ответ куратора теперь открывается во всплывающем окне, не меняя дату дневника. Это работает в Лайте и Продвинутом.'],
    en: ['On Day, coach replies open in a pop-up without changing the diary date. Available in Light and Advanced.'],
  },
  {
    v: '0.59.0',
    ru: ['На вкладке «День» нажмите на плашку «Лайт ⇄» или «Продвинутый ⇄», чтобы сменить режим, не заходя в профиль. Базовый режим остаётся доступен в профиле.'],
    en: ['Tap the Light or Advanced badge on Day to switch modes without opening Profile. Basic mode is still available in Profile.'],
  },
  {
    v: '0.58.1',
    ru: ['На вкладке «День» в Лайте появилась иконка календаря рядом со стрелками. Можно сразу открыть нужную дату, как в Продвинутом.'],
    en: ['Day in Light mode now has a calendar icon next to the arrows. Open any diary date directly, just as in Advanced.'],
  },
  {
    v: '0.58.0',
    ru: ['В Лайте и Продвинутом на вкладке «День» видны новые ответы куратора, даже к отчётам за прошлые даты.',
      'Нажмите уведомление, чтобы прочитать ответ под отчётом за нужный день.'],
    en: ['Day shows new coach replies in both Light and Advanced, including replies to older reports.',
      'Tap a notification to read the reply below the report for that date.'],
  },
  {
    v: '0.57.0',
    ru: [
      'В Лайте вес и шаги вводятся прямо на вкладке «День», а питание, тренировка и самочувствие открываются отдельными кнопками.',
      'В Лайте график веса и процента жира, профиль, расход и графики оформлены как в Продвинутом режиме.',
      'Куратор может ответить клиенту сразу под открытым отчётом.',
    ],
    en: [
      'In Light mode, enter weight and steps directly on Day and use separate buttons for nutrition, workouts, and wellbeing.',
      'Light mode uses the same body trend chart, Profile, Expenditure, and Charts layouts as Advanced mode.',
      'Coaches can reply directly below the open client report.',
    ],
  },
  {
    v: '0.56.16',
    ru: ['На вкладке «День» кнопка «Кабинет куратора» показывает число непросмотренных отчётов. Откройте отчёт, чтобы отметить его просмотренным.'],
    en: ['On Day, the Coach dashboard button shows how many reports are unread. Open a report to mark it as read.'],
  },
  {
    v: '0.56.15',
    ru: ['В Продвинутом режиме средний вес за 7 дней помещается в одну строку.',
      'Кнопка «Динамика веса» на вкладке «День» показывает вес и процент жира на одном графике.'],
    en: ['In Advanced mode, the 7-day average weight fits on one line.',
      'Weight trend on Day shows weight and body fat percentage on one chart.'],
  },
  {
    v: '0.56.14',
    ru: ['В кабинете куратора на широком экране отчёт клиента и график теперь рядом.',
      'На вертикальном планшете вес, баланс и отклонение от цели собраны сверху. На телефоне раскладка прежняя.'],
    en: ['On wide screens, the coach dashboard shows the client report and chart side by side.',
      'On portrait tablets, weight, energy balance and the difference from the calorie target are grouped at the top. The phone layout is unchanged.'],
  },
  {
    v: '0.56.13',
    ru: ['У кураторов с активными клиентами на «Дне» появилась кнопка «Кабинет куратора». Кнопка «Мой дневник» возвращает обратно.',
      '«Пригласить клиента» рядом с «Мой дневник». Выход из аккаунта остаётся в настройках профиля.'],
    en: ['Coaches with active clients can open the dashboard from Day and return with My log.',
      'Invite a client is next to My log. Sign out remains in Profile settings.'],
  },
  {
    v: '0.56.12',
    ru: ['В «Профиле» вместо импорта FatSecret одна кнопка подключения. Загрузка питания и файлов доступна на вкладке «День».'],
    en: ['Profile now has one FatSecret connection button instead of a FatSecret import button. Nutrition and file imports remain available on Day.'],
  },
  {
    v: '0.56.11',
    ru: ['На «Дне» тренировка теперь перед отчётом, а подсказка о питании рядом с заголовком. Импорт: FS и FS CSV.',
      'На вкладке «Расход» прогноз цели поднят наверх. Подсказки рядом с заголовками объясняют расчёты.',
      'В «Графиках» список всегда виден, подсказки объединены, PDF и PNG доступны сразу, а на графике веса показана ориентировочная дата цели.'],
    en: ['On Day, workouts now precede the report, nutrition help is by the heading, and the import buttons read FS and FS CSV.',
      'On Expenditure, the goal forecast is first, and help sits next to the corresponding headings.',
      'On Charts, the metric picker is always visible, help is combined, PDF and PNG are immediately available, and the weight chart shows an estimated goal date.'],
  },
  {
    v: '0.56.10',
    ru: ['В Продвинутом режиме «Утренний вес» и «Шаги» снова рядом даже на узком экране. Цифры стали чуть меньше, остальной текст не изменился.'],
    en: ['In Advanced mode, weight and steps sit side by side even on narrow screens. Only the numbers are slightly smaller.'],
  },
  {
    v: '0.56.9',
    ru: ['На вкладке «День» вес и число шагов целиком помещаются в полях на узких экранах. Размер остального текста не меняется.'],
    en: ['On Day, weight and step counts fit their fields on narrow screens without shrinking the surrounding text.'],
  },
  {
    v: '0.56.8',
    ru: ['На вкладке «День» в Продвинутом режиме названия белков, жиров и углеводов написаны полностью. Единицы измерения больше не повторяются у цифр, а на узком экране карточки идут по две в ряд.'],
    en: ['In Advanced mode, Day shows full macro labels, without repeating units next to the numbers. On narrow screens, nutrition cards are displayed two per row.'],
  },
  {
    v: '0.56.7',
    ru: ['В кабинете куратора пришедшие отчёты и клиенты, которым нужно внимание, видны в начале списка. Отчёт открывается сразу за выбранную дату.', 'Динамика клиента, комментарии и управление ведением доступны из его карточки. Баланс и отклонение от плана показаны отдельно.'],
    en: ['Incoming reports and clients needing attention appear first in the coach dashboard. Reports open directly on the selected date.', 'Open a client to see progress, comments and coaching controls. Energy balance and the difference from target are shown separately.'],
  },
  {
    v: '0.56.6',
    ru: ['В Продвинутом режиме настройки профиля собраны в шесть разделов. Целевой вес, калории и белок видны ещё до открытия формы.', 'В «Источниках данных» виден статус FatSecret и доступно управление подключением.'],
    en: ['Advanced profiles group settings into six sections. Goal weight, calories and protein are visible before opening their settings.', 'Data sources shows the FatSecret connection status and provides a shortcut to manage it.'],
  },
  {
    v: '0.56.5',
    ru: ['В Продвинутом режиме «Расход» разделён на выбранный день, недельное среднее и оценку по весу. Прогноз цели виден перед подробностями.', 'На вкладке «Графики» можно выбрать нужный показатель без сброса периода и скачать выбранный график в PNG или PDF.'],
    en: ['In Advanced mode, Expenditure separates the selected day, weekly average, and weight-based estimate. The goal forecast appears before the details.', 'On Charts, switch metrics without resetting the period and export the selected chart as PNG or PDF.'],
  },
  {
    v: '0.56.4',
    ru: ['В Продвинутом режиме отчёт за день теперь сразу под питанием. Формы тренировок и замеров можно свернуть, а пояснения открываются кнопкой i.', 'Кнопка «Свой фудтрекер» теперь называется «Фудтрекер А•Balance».'],
    en: ['In Advanced mode, the daily report is now just below Nutrition. Collapse workout and measurement forms, and tap i to read explanations.', 'The Russian food tracker button now displays the Activity Balance name.'],
  },
  {
    v: '0.56.3',
    ru: ['Кнопка FatSecret на вкладке «День» загружает питание за выбранную дату, в том числе за вчера.'],
    en: ['The FatSecret button on the Day tab loads nutrition for the selected date, including yesterday.'],
  },
  {
    v: '0.56.2',
    ru: ['В английской версии календарь остаётся справа при смене даты, а дни недели и месяцы в заголовке сокращены.'],
    en: ['The calendar button stays on the right when you change dates. The English Day header uses short weekdays and months.'],
  },
  {
    v: '0.56.1',
    ru: ['На вкладке «День» русские названия дней недели сокращены, кнопка календаря расположена справа.'],
    en: ['The Day tab uses short weekday names in Russian and keeps the calendar button on the right.'],
  },
  {
    v: '0.56.0',
    ru: ['На вкладке «День» можно открыть свой фудтрекер, загрузить данные напрямую из FatSecret или импортировать CSV.'],
    en: ['From the Day tab, open the food tracker, load directly from FatSecret, or import a CSV file.'],
  },
  {
    v: '0.55.0',
    ru: ['Перед подключением куратора вы увидите, какие данные ему будут доступны и с какой даты.', 'Фото еды открываются куратору только по вашему выбору. Доступ можно изменить или отозвать в профиле.'],
    en: ['Before connecting a coach, review what they can access and from which date.', 'Share meal photos with your coach only if you choose to. You can change or revoke access in your profile.'],
  },
  {
    v: '0.54.0',
    ru: ['Настройки профиля, в том числе цели по калориям и белку, доступны во всех режимах.', 'Дневной и недельный баланс энергии перенесены на вкладку «Расход», которая теперь доступна и в Chill.'],
    en: ['Profile settings, including calorie and protein targets, are available in every mode.', 'Daily and weekly energy balance moved to the Expenditure tab, now available in Chill.'],
  },
  {
    v: '0.53.0',
    ru: ['В кабинете куратора появились список полученных отчётов, календарь и графики клиента.', 'В отчёте виден вес клиента. Пояснение к прогнозу раскрывается кнопкой i.'],
    en: ['The coach dashboard now includes received reports, a calendar and client charts.', 'Daily reports show client weight. Tap i to read the forecast explanation.'],
  },
  {
    v: '0.52.0',
    ru: ['В «Питании» можно вручную загрузить КБЖУ за сегодня или за выбранный период из FatSecret.', 'Перед обновлением сегодняшней записи видны сохранённые и новые итоги. Белки, жиры и углеводы отображаются до сотых.'],
    en: ['Manually import today’s nutrition or a selected date range from FatSecret in Food.', 'Compare saved and new totals before refreshing today. Protein, fat and carbs are shown to two decimal places.'],
  },
  {
    v: '0.51.1',
    ru: ['При повторном входе восстанавливаются профиль, цели, настройки уведомлений и записи дневника.'],
    en: ['Signing back in restores your profile, goals, notification settings and diary entries.'],
  },
  {
    v: '0.51.0',
    ru: ['В один день можно записать несколько тренировок. Каждая учитывается в расходе энергии, недельном счётчике и отчётах.'],
    en: ['Log multiple workouts in one day. Each session is included in energy estimates, weekly totals and reports.'],
  },
  {
    v: '0.50.3',
    ru: ['На узких экранах все данные клиента в кабинете куратора помещаются в карточку без горизонтальной прокрутки.'],
    en: ['On narrow screens, client details fit in a coach dashboard card without horizontal scrolling.'],
  },
  {
    v: '0.50.2',
    ru: [
      'Неотправленные записи остаются за вашим аккаунтом при выходе и синхронизируются после повторного входа.',
      'Исправлены обновление полей дневника, открытие календаря и сохранение времени отправки отчёта.',
    ],
    en: [
      'Unsynced entries stay with your account when you sign out and sync when you sign back in.',
      'Fixed diary field updates, calendar opening, and the sent time on diary reports.',
    ],
  },
  {
    v: '0.50.1',
    ru: ['Повторные правки дневника и профиля сохраняются, пока идёт синхронизация. Отправка возобновляется после восстановления сети.'],
    en: ['Diary and profile edits are preserved while syncing. Pending changes are sent when the connection returns.'],
  },
  {
    v: '0.50.0',
    ru: [
      'В отчёте куратора видны баланс энергии, активность и таблица КБЖУ с фактом, целью и разницей.',
      'Комментарий куратора появляется в дневнике за выбранную дату, в том числе за архивный день.',
      'На вкладке «День» строка баланса стала компактнее, а БЖУ плана вынесены на отдельную строку.',
    ],
    en: [
      'The coach report shows energy balance, activity, and a nutrition table with actual values, targets, and differences.',
      'Coach feedback appears in the diary on the selected date, including archived days.',
      'The Day tab has a more compact energy summary and a separate line for target macros.',
    ],
  },
  {
    v: '0.49.0',
    ru: [
      'В профиле можно выбрать дату, с которой куратор видит дневник и графики. Чтобы открыть старые записи, подтвердите выбранную дату.',
      'В кабинете куратора можно открыть разрешённые записи дневника по дате.',
    ],
    en: [
      'Choose the date from which your coach can see your diary and charts. Confirm the date to share earlier entries.',
      'Coaches can open shared diary entries by date.',
    ],
  },
  {
    v: '0.48.0',
    ru: [
      'В каталоге питания больше привычных продуктов, фруктов, ягод, морепродуктов и разных видов икры.',
      'Поиск учитывает вид продукта и способ обработки. При русскоязычном запросе в английском интерфейсе видно и русское название.',
    ],
    en: [
      'The food catalog now includes more everyday foods, fruits, berries, seafood, and roe.',
      'Search distinguishes food varieties and preparation methods. Russian queries in the English interface also show the Russian food name.',
    ],
  },
  {
    v: '0.47.0',
    ru: [
      'В разделе «Питание» теперь видны КБЖУ за день и четыре приёма пищи. Фото еды, штрихкод и другие способы ввода открываются из выбранного приёма.',
      'Русский поиск точнее находит продукты. В каталог добавлены новые позиции, а неполные данные магазинного товара можно дополнить с этикетки.',
    ],
    en: [
      'Nutrition now shows daily totals and four meal slots. Choose a meal to add food by photo, barcode, or another input method.',
      'Russian food search is more precise. The catalog has new entries, and you can fill in missing nutrition data from the label.',
    ],
  },
  {
    v: '0.46.0',
    ru: [
      'Chill mode показывает вес и процент жира на одном графике, а также прогноз достижения цели.',
      'Под кнопкой «Добавить» доступны отдельные действия для отчёта куратору и скачивания общего отчёта в PNG.',
      'Импорт CSV и PDF из FatSecret показывает даты перед сохранением и пропускает дни, где питание уже есть.',
    ],
    en: [
      'Chill mode shows weight and body fat on one chart, along with a forecast for your goal.',
      'Use the separate actions below Add to report to a coach or download the standard daily report as a PNG.',
      'FatSecret CSV and PDF imports show the dates before saving and skip days that already have nutrition entries.',
    ],
  },
  {
    v: '0.45.1',
    ru: ['Исправлен импорт CSV из FatSecret в режиме «Чиловый»: калории, белки, жиры и углеводы сразу отображаются в открытом диалоге питания.'],
    en: ['Fixed FatSecret CSV import in Chill mode: calories, protein, fat and carbs now appear immediately in the open nutrition dialog.'],
  },
  {
    v: '0.45.0',
    ru: [
      'Новый режим «Чиловый»: вводите вес, питание, активность, самочувствие и замеры тела через короткие диалоги.',
      'Смотрите результаты за 14 дней: четыре компактных графика веса, калорий, шагов и самочувствия прямо на вкладке «День».',
      'В лёгком режиме доступны импорт FatSecret, фото еды и предупреждения при несовпадении калорий с БЖУ.',
    ],
    en: [
      'New Chill mode: log weight, food, activity, wellbeing and body measurements in quick dialogs.',
      'See your last 14 days right on the Day screen with four compact weight, calories, steps and wellbeing charts.',
      'Chill mode also offers FatSecret import, food photos and warnings when calories disagree with macros.',
    ],
  },
  {
    v: '0.44.0',
    ru: [
      'Отчёт дня картинкой теперь в стиле Dark Premium: тёмные карточки, выразительная шапка и более чёткие цветовые статусы.',
      'При переборе калорий красным выделяется только превышение над целевым коридором. Палитра для дальтоников сохранена.',
    ],
    en: [
      'Daily report images now use Dark Premium styling with dark cards, a refined header, and clearer status colors.',
      'When calories exceed the target range, only the excess segment is highlighted red. The colorblind-friendly palette is preserved.',
    ],
  },
  {
    v: '0.43.0',
    ru: [
      'Исправлено подключение Telegram: ссылка привязки больше не становится недействительной при открытии бота. Повторное нажатие «Подключить» использует тот же код, пока он действителен.',
    ],
    en: [
      'Fixed Telegram account linking: the link no longer expires when opening the bot. Tapping Connect again reuses the same code while it is still valid.',
    ],
  },
  {
    v: '0.42.0',
    ru: [
      'Заработал вход через Google: дневник хранится на сервере и одинаков на телефоне и компьютере. Без входа всё по-прежнему хранится только на этом устройстве.',
      'Клиент и куратор теперь связываются по коду куратора через сервер: куратор видит дневник клиента в своём кабинете.',
      'Вход по почте приходит ссылкой: откройте её в том же браузере. Пока он работает только для команды проекта, остальным — через Google.',
    ],
    en: [
      'Sign in with Google now works: your diary is stored on the server and is the same on your phone and computer. Without signing in, everything stays on this device as before.',
      "Clients and coaches now connect through the server with the coach's code, and the coach sees the client's diary in their dashboard.",
      'Email sign-in now sends a link: open it in the same browser. For now it only works for the project team; everyone else, please use Google.',
    ],
  },
  {
    v: '0.41.0',
    ru: [
      'Профиль → «Куратор»: если куратора нет, можно оставить заявку «Хочу куратора» — цель, как с вами связаться и пара слов о себе. Цифры из профиля прикладываются только по галочке.',
      'Заявка приходит команде письмом, куратора пока подбираем вручную и пишем вам сами.',
    ],
    en: [
      'Profile → "Coach": if you have no coach, you can send an "I want a coach" request with your goal, how to reach you and a few words about yourself. Profile numbers are attached only if you tick the box.',
      'The request reaches the team by email. For now we match coaches by hand and contact you ourselves.',
    ],
  },
  {
    v: '0.40.0',
    ru: [
      'Новый вид «Отчёта картинкой» для куратора: фирменная шапка с датой и итогом («! мимо: 3»), одна фраза о том, что пошло не так, шкалы калорий, белка и шагов с зоной цели, как на «Дне», и плитки с остальными показателями.',
      'Если включены «Цвета для дальтоников», отчёт тоже рисуется синим и оранжевым. Исправлено: если вес не изменился, вместо «▼ 0,00» пишется «= 0,00».',
    ],
    en: [
      'New look for "Report as image": a branded header with the date and result ("! missed: 3"), one sentence on what went off track, calorie, protein and step bars with the target zone like on the Day screen, and tiles with everything else.',
      'With colorblind colors on, the report uses blue and orange too. Fixed: an unchanged weight now shows "= 0.00" instead of "▼ 0.00".',
    ],
  },
  {
    v: '0.39.0',
    ru: [
      'Питание: если калории, введённые вручную, заметно расходятся с БЖУ (Б×4 + Ж×9 + У×4), под полями появляется предупреждение и кнопка «Пересчитать по БЖУ». Небольшую разницу (до 100 ккал или 15 %) — из‑за клетчатки, алкоголя или округлений в FatSecret — не отмечаем.',
      'Исправлено: если калории считались по БЖУ, добавление продукта или блюда по фото больше не сбрасывает их до калорий одного этого блюда.',
    ],
    en: [
      'Food: if the calories you typed are far off the macros (P×4 + F×9 + C×4), a warning and a "Recalculate from macros" button appear under the fields. Small gaps (up to 100 kcal or 15%) from fiber, alcohol or FatSecret rounding are not flagged.',
      'Fixed: when calories were calculated from macros, adding a food or a photo meal no longer resets them to that one meal\'s calories.',
    ],
  },
  {
    v: '0.38.1',
    ru: ['Тренировки недели: убрана полоска прогресса (дублировала счётчик), а у дней с тренировкой рядом с названием дня теперь зелёная галочка — «Пн ✓».'],
    en: ['Workouts this week: the progress bar is gone (it repeated the counter), and days with a workout now have a green check next to the day name — "Mo ✓".'],
  },
  {
    v: '0.38.0',
    ru: [
      'Тренировки недели: в карточке «Тренировка» — неделя с понедельника по воскресенье, у каждого дня отметка «С» (силовая) или «К» (кардио), счётчик «2 из 3 за неделю» и подсказка, сколько осталось. Рекомендуем 3 тренировки в неделю, из них силовых не меньше 2; своё число (от 2 до 7) — в Профиле. Если есть куратор, цель недели может предложить он.',
    ],
    en: [
      'Workouts this week: the Workout card shows the week from Monday to Sunday with an "S" (strength) or "C" (cardio) mark for each day, a "2 of 3 this week" counter and how many are left. We recommend 3 workouts a week, at least 2 of them strength; set your own number (2 to 7) in Profile. If you have a coach, they can suggest the weekly goal.',
    ],
  },
  {
    v: '0.37.0',
    ru: [
      'Итог дня по цели: под калориями и белком — шкала с коридором цели и статус («✓ в коридоре», «▲ перебор +320», «ещё 660–840»), в заголовке питания — «✓ день в цели» или «! мимо: 2». День закрывается в 21:00, кнопкой «Закрыть день» или отправкой отчёта; в календаре под каждым днём — его итог. В Профиле появились цвета для дальтоников.',
      'Подсказка по планке раз в неделю: приложение объясняет, почему вес идёт не по плану, и предлагает одно действие — «Применить» или «Не сейчас». Если есть куратор, подсказка сначала уходит ему.',
      'Исправлено: в режиме набора массы профицит в «Балансе» больше не красный, а дефицит — не зелёный.',
    ],
    en: [
      'Day result against your target: calories and protein get a bar with the target range and a status ("✓ in range", "▲ over +320", "660–840 to go"), and the food card shows "✓ day on target" or "! missed: 2". The day closes at 21:00, with "Close the day" or when you send the report; the calendar shows each day\'s result. Profile now has color-blind friendly colors.',
      'A weekly target tip: the app explains why your weight is off plan and suggests one action — "Apply" or "Not now". If you have a coach, the tip goes to them first.',
      'Fixed: in the weight gain mode, a surplus in "Balance" is no longer red and a deficit no longer green.',
    ],
  },
  {
    v: '0.36.1',
    ru: ['Замеры тела: когда начинаете вводить новый замер, серая подсказка пропадает только у этого поля, остальные прошлые значения остаются видны. Пока замер неполный, виден прошлый % жира и подсказка, что ещё ввести.'],
    en: ['Body measurements: when you start entering a new measurement, only that field loses its grey hint, the other previous values stay visible. Until the measurement is complete you see the previous body fat % and what is still missing.'],
  },
  {
    v: '0.36.0',
    ru: ['Крупный шрифт: Профиль → «Размер шрифта» → «Крупный». Текст, поля и кнопки становятся примерно на 20 % больше, подписи на графиках тоже.'],
    en: ['Large text: Profile → "Text size" → "Large". Text, fields and buttons get about 20% bigger, chart labels too.'],
  },
  {
    v: '0.35.0',
    ru: [
      'Дополнительные замеры по желанию: грудь, бицепс, а мужчинам и бёдра (по ягодицам). На % жира не влияют, в дни без замера видны последние значения.',
      'Новый график «Объёмы тела» на «Графиках»: насколько изменились шея, живот, бёдра, грудь и бицепс за период.',
    ],
    en: [
      'Optional extra measurements: chest, biceps and, for men, hips (around the buttocks). They do not affect body fat %, and your latest values show on days without a measurement.',
      'New "Body measurements" chart: how your neck, waist, hips, chest and biceps changed over the period.',
    ],
  },
  {
    v: '0.34.0',
    ru: ['Справочник продуктов дополнен базой USDA: ещё около 6 400 продуктов (мясо по отрубам, рыба, овощи, фрукты, крупы, молочное), ищутся по-русски и по-английски.'],
    en: ['The food list now includes the USDA database: about 6,400 more foods (meat cuts, fish, vegetables, fruit, grains, dairy), searchable in Russian and English.'],
  },
  {
    v: '0.33.0',
    ru: [
      'Справочник продуктов: кнопка «＋ Продукт» на «Дне» — около 350 продуктов и блюд с КБЖУ на 100 г, обычной порцией и источником, поиск по-русски и по-английски.',
      'Свои продукты и блюда со своими порциями: сохраняются и находятся в поиске, в том числе при подсчёте по фото.',
      'Магазинные товары из открытой базы Open Food Facts: поиск по названию или по штрихкоду (снимок или цифры).',
    ],
    en: [
      'Food list: the "＋ Food" button on the Day screen, about 350 foods and dishes with calories and macros per 100 g, a typical portion and a source, searchable in Russian and English.',
      'Your own foods and dishes with your own portions: saved and found in search, including in photo estimates.',
      'Store products from the open Open Food Facts database: search by name or by barcode (a photo or the digits).',
    ],
  },
  {
    v: '0.32.1',
    ru: ['«Обратная связь» теперь открывает группу отзывов в Telegram.'],
    en: ['"Feedback" now opens the feedback group in Telegram.'],
  },
  {
    v: '0.32.0',
    ru: ['Профиль → «Обратная связь»: выберите «ошибка», «идея» или «вопрос», и приложение подготовит сообщение с версией и устройством для отправки в Telegram.'],
    en: ['Profile → "Feedback": pick "bug", "idea" or "question" and the app prepares a message with the version and device to send in Telegram.'],
  },
  {
    v: '0.31.0',
    ru: [
      'Фото: демо-оценка собирает черновик по названию блюда. Продукт из справочника получает своё КБЖУ и обычную порцию, незнакомое блюдо — примерные значения с пометкой «проверьте».',
      'В справочник продуктов добавлены блины и панкейки.',
    ],
    en: [
      'Photo: the demo estimate builds the draft from the dish name. A food from the list gets its own calories, macros and a typical portion; an unknown dish gets rough values marked "check".',
      'Pancakes and crepes added to the food list.',
    ],
  },
  {
    v: '0.30.0',
    ru: ['В «О приложении» появился список «Что нового»: коротко о последних изменениях.'],
    en: ['"About" now has a "What\'s new" list with a short summary of recent changes.'],
  },
  {
    v: '0.29.0',
    ru: ['Приветствие по имени вверху экрана «День» с учётом времени суток.'],
    en: ['A greeting with your name at the top of the Day screen, based on the time of day.'],
  },
  {
    v: '0.28.0',
    ru: ['Профиль → «Wiki: баланс энергии»: 20 исследований об адаптации, белке, составе рациона и расходе энергии, с кратким выводом и ссылками.'],
    en: ['Profile → "Wiki: energy balance": 20 studies on adaptation, protein, diet composition and energy expenditure, with short takeaways and links.'],
  },
  {
    v: '0.27.0',
    ru: ['Профиль → «О приложении»: номер версии и дата выпуска, документы и контакты.'],
    en: ['Profile → "About": version number and release date, documents and contacts.'],
  },
  {
    v: '0.26.0',
    ru: ['Графики: проведите пальцем или мышью, и над графиком появятся дата и значения всех линий в этот день.'],
    en: ['Charts: drag a finger or the mouse to see the date and every line\'s value for that day above the chart.'],
  },
  {
    v: '0.25.0',
    ru: ['Замеры тела: в день без замера серым показаны последние значения и % жира с датой замера.'],
    en: ['Body measurements: on a day without a measurement, the latest values and body fat % are shown in grey with their date.'],
  },
  {
    v: '0.24.0',
    ru: ['Telegram-бот: быстрый ввод веса, шагов и самочувствия одним сообщением и сводка за неделю. Заработает после подключения сервера.'],
    en: ['Telegram bot: log weight, steps and how you feel in one message, plus a weekly summary. Works once the server is connected.'],
  },
  {
    v: '0.23.0',
    ru: ['Перенос данных из прототипа «Ежедневный отчёт»: кнопка «Импорт резервной копии» сама узнаёт его файл и не затирает уже заполненное.'],
    en: ['Move your data from the "Daily report" prototype: "Import backup" recognises its file and keeps what you have already filled in.'],
  },
];
