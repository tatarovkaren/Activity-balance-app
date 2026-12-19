import { helpEnCard } from './referenceCards';
// Profile → Help and FAQ. Keep the guide IDs and question order in sync across languages.
export const helpEn = {
  ...helpEnCard,
  "back": "Back",
  "motto": "Start with weight, food and steps. Add other details when you need them.",
  "intro": "A guide to both Light and Advanced: start here, browse the guides, or find an answer below.",
  "quickTitle": "Quick start",
  "quick": [
    "Sign in to keep your own diary. Demo shows an example but does not retain changes.",
    "Confirm your date of birth, sex for the formula, height and current weight. Choose an intake goal or start the diary without a target.",
    "On Day, choose a date and log weight, steps and food. Add workouts and wellbeing if useful.",
    "Use Charts to see trends and Expenditure to check your estimate and its confidence.",
    "If you have a coach, send a report from the bottom of Day."
  ],
  "guideTitle": "Step-by-step guides",
  "guideNote": "Select a section to see its instructions.",
  "shotCaption": "Example with demo data",
  "stream": {"legacyQuestion": "Where can I read a coach reply?", "question": "How do I message my coach?", "client": "In Light and Advanced, open Messages at the top of Day. You can message your active coach without a report. Report comments stay in the same conversation; use the label to open the report date. If a message has a Reply button, swipe left across the message bubble to start a quoted reply. Sent messages are stored on the server; drafts stay on this device. After coaching ends, open Messages on Day to reach the archive. Archived conversations are read-only. Demo messages are not sent to the server.", "coach": "Open a client and choose Messages to write without a report, or Comment on report to link a message to the selected report. On a wide screen, these buttons are in the pinned client card. Both kinds of messages appear in the same conversation. If a message has a Reply button, swipe left across the message bubble to start a quoted reply. Emoji and quick phrases go into the draft without sending. Open Message archive from inside Messages. If you have no active clients but still have message history, choose Messages under Dashboard actions. The archive is read-only and does not grant access to former clients’ diaries or reports."},
  "guide": [
    {
      "id": "start",
      "title": "First sign-in",
      "text": [
        "Choose a language and accept the three required agreements. Marketing messages are optional.",
        "Sign in to save entries. In the demo, start from scratch or explore a sample diary. Leaving or refreshing resets it. Choose Guided, Quick tips or On my own in Profile → Help and account → Guidance. Tips appear on today’s date in Light and Advanced. Restarting tips preserves your entries.",
        "Use your coach’s invitation link or enter their code during setup or later in Profile."
      ]
    },
    {
      "id": "onboard",
      "title": "Setup and goals",
      "text": [
        "Confirm the sex used in the formula and enter your date of birth, height and current weight. Date of birth gives your age; the app is for ages 18 and over. Height and weight help estimate expenditure. Current weight is also your first diary entry.",
        "Name, goal weight and step target are optional. Then choose to lose, maintain or gain weight, or explicitly start without a target. A new account opens the diary in Light."
      ]
    },
    {
      "id": "profile",
      "title": "What to set in Profile",
      "text": [
        "Use My details and goals to update your height, target weight, steps and nutrition settings. Switching diary modes keeps your settings.",
        "About shows the version and recent changes. Include the version and device when reporting a problem."
      ]
    },
    {
      "id": "goal",
      "title": "Calorie and macro goals",
      "text": [
        "The starting target uses your goal and estimated expenditure from the details you entered. Later the app uses food logs and weight changes to refine expenditure. The automatic target stays unchanged when the records are not reliable enough to revise it.",
        "Protein is based on total body weight until suitable measurements are available to estimate body fat, then on lean mass. The app also calculates fat and carbohydrate targets. Previously saved targets are not rewritten.",
        "A new goal suggested by your coach appears in Profile. It takes effect only after you accept it."
      ]
    },
    {
      "id": "day",
      "title": "Day: date, weight, steps and connection",
      "text": [
        "Both Light and Advanced have a calendar next to the arrows. Select the date before logging or sending a report.",
        "In Light, open Weight or Activity (steps and workouts), enter your data and tap Save. Advanced shows more details. The mode badge changes the display, not your nutrition goal.",
        "Tap the date on Day to return to today. The step bar updates as you type; in Light, tap Save to keep your changes.",
        "Green arrows mean the server is responding. Red means the connection is offline or unconfirmed, or you are using the diary without a cloud account. Tap the icon for details. If Retry sync appears, use it to try again."
      ]
    },
    {
      "id": "food",
      "title": "Nutrition and the food tracker",
      "text": [
        "On Day, use Food in Light or Add food in the Advanced nutrition card. The shared menu offers manual entry, the built-in tracker, FatSecret, file import and PhotoLab BETA when available.",
        "Choose Add food or Food tracker. Expand Other ways if manual entry and imports are hidden. Select a meal and serving. Tap a saved catalogue item to edit its weight, move it or delete it.",
        "Repeat a recent meal from the food menu, or choose Repeat next to a meal in the tracker. Check the portions before saving. The original meal does not change.",
        "For packaged food, try searching by name or barcode. Check the result against the label."
      ]
    },
    {
      "id": "workout",
      "title": "Workouts and heart rate",
      "text": [
        "Strength workout expenditure is estimated from duration and weight. Cardio uses average heart rate when entered, otherwise an estimate based on weight and duration.",
        "Both modes have average and maximum heart-rate fields when logging by heart rate. The average is used for the estimate; maximum can be recorded for the report.",
        "If your daily total already includes steps from walking, running or other step-based cardio, add their count to the workout. The app subtracts them from ordinary steps to avoid counting the activity twice. You can log multiple workouts per day.",
        "You can set a weekly goal above 7 in Profile. In Advanced, the Day counter includes each workout with a duration."
      ]
    },
    {
      "id": "comment",
      "title": "Wellbeing and daily reports",
      "text": [
        "Choose a wellbeing score from 1 to 10 in either mode. In Light, tap Save in the form. Use the comment to explain anything unusual.",
        "At the bottom of Day, open the report, check its date and confirm sending it to your coach. Downloading a report does not send it. If it is waiting for a connection, the server has not accepted it yet.",
        "In either mode, use Coach replies at the top of Day to reopen the conversation and reply. The report date is separate from the send time. History is above the reply field. Reply opens a quote; emoji goes into the draft and does not send it."
      ]
    },
    {
      "id": "fact",
      "title": "Expenditure and confidence",
      "text": [
        "On Day, the data reliability bar shows logging coverage over 28 days. Tap the info button to open a window with the color legend, reliability score, daily records and target.",
        "Daily burn, average burn and the diary-refined estimate are different figures. The estimate takes account of how much data you have, how recent it is, weekday and weekend coverage, and consistency.",
        "By default, an incomplete log leaves calories out of the expenditure calculation, but does not by itself exclude the weigh-in. On Expenditure you can include logged weight or nutrition separately without changing the diary or clearing its mark. Unusual weigh-ins and the following 2–3 days can be left out of the weight trend. Logged fields do not prove target adherence or capture everything you ate.",
        "By plan uses the pace of your active target. By trend uses observed changes in weight. A date or range is an estimate if the pace continues. The trend date may be absent when evidence is limited or recent weeks do not support a pace toward the goal."
      ]
    },
    {
      "id": "charts",
      "title": "Charts and body measurements",
      "text": [
        "Choose a metric and date range on Charts. The range stays selected when you switch metrics. Tap a chart to see its values and the selected date beside the title. Tap that date to clear the cursor without changing the date range.",
        "On the Body fat % chart, a dashed line connects points more than 7 days apart without filling in missing values. Choose PNG or PDF to save a branded chart with the Activity Balance logo. Save the PDF from the print menu. On Day, weight and estimated body fat appear as separate lines when there is enough data. The selected weight-chart period and the goal forecast in Expenditure can use different periods and methods. When the forecast provides a date range, a band appears below the weight chart.",
        "Enter body measurements for the date you took them. Previous measurements shown as hints do not create new entries.",
        "Open Charts and choose a date range. Choose Steps. Tap the chart to see the step count for a day."
      ]
    },
    {
      "id": "photo",
      "title": "Food photos: estimates, not measurements",
      "text": [
        "Open the food menu on Day and choose PhotoLab · BETA if available. In demo mode the app shows a sample draft without analysing your photo.",
        "Review the foods, portions and ingredients you cannot see, such as oil or sauce. A photo alone does not guarantee accuracy.",
        "Edit the draft before saving. If you know the weight, enter it instead of relying on the photo estimate."
      ]
    },
    {
      "id": "import",
      "title": "FatSecret, history and backups",
      "text": [
        "Connect FatSecret in Profile → Data sources. To import, open Day → Food (Light) or Day → Add food (Advanced), then FatSecret. A successful direct import returns to Day. The window stays open if there is an error or nothing was added.",
        "If direct import is unavailable, export your diary from FatSecret and choose FS CSV. The web app supports CSV and supported PDF reports. Check the selected dates; empty days are skipped and manual entries are not overwritten.",
        "Use the export option in Data sources to make a backup. Save the file before clearing your browser or moving local data."
      ]
    },
    {
      "id": "curator",
      "title": "Clients and the coach dashboard",
      "text": [
        "Client progress labels a target from a submitted report with its date. Otherwise it uses only the shared diary. If the calculation date has no applicable weigh-in, a manual setting does not stand in for calculated nutrition targets.",
        "Connect a coach by code or invitation link. You choose what they can access. Earlier diary entries are private by default; confirm an earlier date separately if you want to share them.",
        "If you have connected clients, Day shows a Coach dashboard button. Its badge counts unreviewed reports. At the top of the dashboard you can return to your diary or invite a client.",
        "On a phone, open Conversation in the report. On a wide screen it sits beside the report. You can edit quick phrases before sending.",
        "New reports appear first in the received reports list. Reviewed reports are grouped by month in a collapsed archive. Review markers are saved in this browser."
      ]
    },
    {
      "id": "notify",
      "title": "Push and Telegram notifications",
      "text": [
        "Go to Profile → Notifications → Morning weigh-in and set separate local times for weekdays (Mon–Fri) and weekends (Sat–Sun). If you have already logged today’s weight, no reminder is sent.",
        "Enable push in Profile → Notifications separately for each browser or installed web app. Grant permission and test it on your device.",
        "On iPhone and iPad, launch Activity Balance from the Home Screen and enable push there. On Android, check permissions for your browser or installed app.",
        "To connect Telegram, use Connect in notification settings, start the bot and verify the link in the app. If its buttons stay in the old language, send /start again. Use Week or /week for the summary."
      ]
    },
    {
      "id": "settings",
      "title": "Modes, language and keeping your entries",
      "text": [
        "Switch modes using the badge on Day or in appearance settings. Light and Advanced share the same diary and goals.",
        "Change language, theme and text size in Profile. Find the current version under About.",
        "You can keep logging offline. If the app warns that it could not save locally, keep the page open until you retry saving or syncing."
      ]
    }
  ],
  "faqTitle": "Frequently asked questions",
  "faq": [
    {
      "q": "How do I switch modes?",
      "a": "Tap the Light or Advanced badge on Day. Your entries, goals and read coach replies stay as they are."
    },
    {
      "q": "Can I log yesterday’s data?",
      "a": "Yes. Open the calendar on Day in either mode and choose the date. Check it again in the report confirmation before sending."
    },
    {
      "q": "What do the arrows next to the mode badge mean?",
      "a": "Green means the server is responding, not that every entry is uploaded. Red means the connection is unconfirmed or you are using the diary without a cloud account. Tap the icon for details; select Retry sync when available."
    },
    {
      "q": "Can I log without internet?",
      "a": "After sign-in, you can log without a connection. The app warns you if it cannot save an entry. Pending entries sync when the connection returns. Without an account, only the demo is available and it does not save changes."
    },
    {
      "q": "Where are my entries stored?",
      "a": "Synced account entries are available on other devices after sign-in. Demo changes are not saved. If you used an earlier diary without an account, you may be able to download a previous copy on that device. It is not uploaded automatically."
    },
    {
      "q": "How do I repeat a meal I already logged?",
      "a": "Tap Repeat next to the relevant meal in the food tracker. Review foods and portions before saving the new entry. The original stays unchanged."
    },
    {
      "q": "Where do I connect FatSecret and import a file?",
      "a": "Connect FatSecret in Profile → Data sources. To import, open Day → Food (Light) or Day → Add food (Advanced), then FatSecret. A successful direct import returns to Day. The window stays open if there is an error or nothing was added. For a file, choose FS CSV."
    },
    {
      "q": "Where do food nutrition values come from?",
      "a": "From reference databases, typical recipes and labels. Products with the same name can differ. For packaged food, use the label per 100 g."
    },
    {
      "q": "How reliable is a photo estimate?",
      "a": "It is a draft, not a measurement. Check foods and portions. Demo does not analyze the image; enter the actual grams if you know them."
    },
    {
      "q": "How do I send a report for the right day?",
      "a": "Choose the date in the calendar. At the bottom of Day, tap Report to coach, check the date and confirm. If the report is waiting for a connection, wait for sending to be confirmed. Downloading a PNG does not send it. In Light and Advanced, today is scored at 23:59 local time, even if you send the report earlier. You can still edit entries afterwards."
    },
    {
      "q": "Why are goals missing from an older report?",
      "a": "The report shows the goals captured when it was sent. An older report may not include them. Update the app, select that day and send the report again. This does not grant access to earlier entries."
    },
    {
      "q": "Where can I read a coach reply?",
      "a": "In either mode, use Coach replies at the top of Day to reopen the conversation and reply. The report date is separate from the send date and time shown on each message. The badge counts new messages; read threads remain available. When signed in, drafts stay on this device if browser storage is available. You can retry if sending fails."
    },
    {
      "q": "What can my coach see?",
      "a": "Only allowed categories and entries from the agreed date onward. Earlier entries are private by default, and food photos require permission. Change access in the coach card."
    },
    {
      "q": "How do I connect or disconnect a coach?",
      "a": "Open the invitation link or enter the code during setup or in your coach card in Profile. You can revoke access there. Your entries stay with you when coaching ends."
    },
    {
      "q": "I’m a coach. Where are my clients and older reports?",
      "a": "If clients are already connected, open Coach dashboard from Day. On a wide screen, client filters are above the report list, and Invite client is to the right of the Clients heading. New reports appear first in the received reports list. Reviewed reports are in the monthly archive."
    },
    {
      "q": "How do I change my morning weigh-in time?",
      "a": "Go to Profile → Notifications → Morning weigh-in and set separate local times for weekdays (Mon–Fri) and weekends (Sat–Sun). If you have already logged today’s weight, no reminder is sent."
    },
    {
      "q": "Why am I not getting web push?",
      "a": "Sign in, turn on push in Profile → Notifications, and allow it in device settings. On iPhone and iPad, add the app to the Home Screen first and open it from its icon. Use a test notification; permissions and delivery depend on your browser and device."
    },
    {
      "q": "Why are the Telegram bot buttons in the wrong language?",
      "a": "Set the language in the app, then send /start again to the connected bot. For the weekly summary, tap Week or send /week."
    },
    {
      "q": "Why is my estimated expenditure different from the formula?",
      "a": "The formula gives a starting estimate. The refined figure blends it with an estimate based on nutrition and weight when there is enough evidence. Reliability measures the quality of the entries, not the probability that the estimate is right."
    },
    {
      "q": "When should I weigh myself?",
      "a": "Weigh under similar conditions, such as in the morning before breakfast, to keep entries comparable. Look at the trend, not one day’s change."
    },
    {
      "q": "What if I miss a few days?",
      "a": "Continue with today. Fill in earlier days only if you know the values. Don’t use zeros for missing data; mark an entry as incomplete if needed."
    },
    {
      "q": "Why log workout steps separately?",
      "a": "For step-based cardio such as walking or running: if the steps already count toward your daily total, the app will avoid counting them again as ordinary walking."
    },
    {
      "q": "How do I change my calorie or protein target?",
      "a": "Open Profile → My details and goals. Choose a goal and pace or set a manual target. If there is not enough evidence for an automatic update, your target for this goal may stay the same."
    },
    {
      "q": "Why is a weight or body-fat line missing?",
      "a": "Check the period and your entries. A weight line on Day needs multiple weigh-ins. Body fat is estimated from body measurements; the line requires suitable measurements."
    },
    {
      "q": "Why do I need to enter my date of birth, sex, height and current weight?",
      "a": "These details are required for the starting estimate. Your birth date is used to calculate age, and current weight is also saved as your first diary entry. Goal weight and body measurements can be added later."
    },
    {
      "q": "How is the starting target different from estimated expenditure?",
      "a": "Expenditure is how much energy you are estimated to use. The target is a guide for intake based on your goal. Initially expenditure comes from a formula, then the app refines it using diary records. An automatic target is not changed when the records are too unreliable."
    },
    {
      "q": "Why did my automatic target stay the same?",
      "a": "Automatic updates need reliable evidence. When it is limited, the app retains the previously accepted target for the same goal or uses a starting estimate. The expenditure estimate can change while the target stays the same."
    },
    {
      "q": "When do weekly tips appear?",
      "a": "The app first checks whether weight is moving toward the goal. A regular food-intake mismatch tip needs enough evidence from two completed weeks. Not now hides the same tip for the same goal for 28 days, but does not hide different reasons or separate safety notices. If you have a coach, you can review their goal proposal."
    },
    {
      "q": "Why is there no trend date, or why is there a range?",
      "a": "A trend date may be absent if the pace cannot be estimated reliably or weight is not moving toward the goal. With medium reliability and a consistent direction, the app shows a range. It is a guide only if the pace continues."
    },
    {
      "q": "Can weight gain trends show how much muscle I gained?",
      "a": "No. With a weight gain goal, Day compares weight and circumferences across two windows in both modes. With paired measurements, the app estimates changes in fat and fat-free mass; Advanced shows the details and chart. Fat-free mass includes water and other tissues. The app skips the composition estimate when measurements are sparse or vary too much. It does not change your calorie target."
    },
    {
      "q": "How do I include weight or nutrition again?",
      "a": "In either mode, open Expenditure and expand the exclusions. For the date, choose Include weight again or Include nutrition again. The other category, your diary entry and its Unusual day mark stay unchanged. You can undo the change in the same section."
    },
    {
      "q": "How do I set my maintenance weight range?",
      "a": "With Maintenance as your goal, open Profile → My details and goals and enter both limits. Day compares your smoothed trend weight with the limits and shows no comparison without recent weigh-ins. The range never changes your goal or calorie target."
    },
    {
      "q": "Is this medical advice?",
      "a": "No. The app tracks entries and calculates estimates. Its numbers do not replace advice from a clinician."
    },
    {
      "q": "How can I see my steps for a week or month?",
      "a": "Open Charts and choose a date range. Choose Steps. Tap the chart to see the step count for a day. The chart shows steps logged in the diary. Days without an entry are skipped. A logged zero appears as a point at zero. The thin amber line shows the median for the selected period. It includes only days with a logged step count, including zero. It is not a step goal."
    }
  ],
  "moreTitle": "Still need help?",
  "more": "To reply to your coach, open Coach replies on Day. If something goes wrong, include the version from About, your device and the step where it happened."
};
