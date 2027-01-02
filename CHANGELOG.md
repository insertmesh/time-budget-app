# Changelog
All notable changes to this project. Newest first.
Format: Keep a Changelog (keepachangelog.com). Versions: vX.YY.

## [Unreleased]

## [v0.15.004] - 2027-01-02
### Added
- Plans: chains can be added to a day type and picked for a single day. A chain takes the place of the normal block.
- Plans, Chains: a plus between steps adds one at that spot.
- Late for the party: 3 lives, shown as hearts. Hitting an obstacle costs one.
- Late for the party: from level 5 every balloon of a level is needed, from level 8 every friend too; the top of the screen counts them.
- Late for the party: level 11 can be picked as start level.

### Changed
- Late for the party: when the last life is gone, the runners stop with hanging heads instead of cheering.
- Plans, Chains: "same time" adds the lengths of the activities. Each keeps its own minutes, and the total can be changed too.
- Tap screen: Chains is now a list of names to pick from, with a "Go to chains" button. It offers the chains that start with the activity you picked.
- Tap screen: activities at the same time are one shared tile, and their time is divided between them.
- Tap screen: a planned chain counts its steps from your tap, not from the planned clock time.
- Late for the party: reaching the door too late or with something missing costs a life and the level is played again. The run ends only when all lives are gone.
- Late for the party: lives are full again at each new level up to level 11, and are not refilled after that.
- Late for the party: a level gives its points only when it is really finished.

### Fixed
- Tap screen: a forgotten tap also ends after 4 hours, and the rest becomes unplanned time, while the morning question is open or the app is waiting for sync.
- Goals: "Use tapped time" no longer counts far too much when a tap runs over several days; each day gets its own part.

## [v0.15] - 2027-01-01
### Added
- Games: a sound icon at the top right of every game, remembered per game, with sound effects. Every game except Jam session also has its own music.
- Games: Quarters and What took longer? have three levels.
- Settings, "Sounds": a main switch "All game sounds". In this test version it is on at the first start.
- "⋯ More" has "Plan next week": it opens Plans → Goals on next week.
- Goals, while a week is not accepted (later weeks, and this week Monday to Wednesday): last week's time per category, "Use tapped time", "Keep", "Suggest" and "Accept week".
- A goal with an "until" date shows if it will be reached.
- Settings: main switches "All alarms and notifications", "All notifications" and "All notification vibrations"; "Missed tap" and "Daily check" each have Notification, Sound and Vibration, with their own vibration pattern.
- Settings: "Vibrate on tile taps".
- Settings: a "Version" row.
- Time boxes also accept 19,30 and 19-30.

### Changed
- Games: Late for the party gets faster and tighter in later levels.
- Games: Not now! shows pictures instead of words, Copy it is stricter, Jam session has longer patterns.
- Settings: UI sounds and game sounds have their own section "Sounds". Sound off no longer causes a vibration.
- Goals: the "more than ideal" colour in the Sleep card is a lighter blue.
- Daily check: once both parts are done, the bottom button is "Close Daily check" and goes back to where you came from.
- Settings, "Remove sent plans": no pop-up any more; it shows under "Show changes" and can be undone.

### Removed
- Goals: the step "Last week" with its Keep / Grow / Reduce labels.
- Settings: "Plan-week day".
- Notifications for "Wait ran out", "Next planned activity", "Start the day" and "Bedtime"; the settings "Vibrate when sound is off", "Also vibrate when sound is on" and short / double / long.

### Fixed
- Goals, planning a week: "Keep" and "Use tapped time" count from that week on, also after "Suggest".
- A later week no longer shows a red status before anything can be tapped.
- Time and length boxes: the phone keyboard's end key now closes the keyboard instead of jumping to the next box.

## [v0.14] - 2026-12-26
### Added
- Settings → "⋯ More" has a page "Games": ten mini games can be played there as a test version with example data.
- Tap screen: sounds that match your tile theme, for tapping a tile, a wait that runs out, a missed tap and the tap after it.
- Settings: the "Undo" sound (off at first). Switched on, it plays on every page when an Undo worked, and for "Change" on the tap screen.
- Testing: points, unlocks, treats and guesses start fresh at every app restart (1000 points). The real records are kept.
- Games: a tap opens the game's options with "Start"; the game then fills the whole screen, with ✕ above the playing area.
- Settings, "Alarms & notifications": main switches "All UI sounds" and "All notification sounds", a switch for each sound and a ▶ test for every sound.
- Banners for Start the day, Next planned activity, Daily check and Bedtime while the app is open.
- Settings: morning and evening time for the Daily check (08:00 and 20:00 at first).

### Changed
- Daily check: new page with two parts, "Open times" and "Plan today" or "Plan tomorrow". Every answer pays its points at once; the day closes when both parts are done.
- Tap screen: tapping the running tile again plays the whole tap sound. Tiles under "Pick" are silent.
- Daily check: "Plan ready" leads straight back to the check, and only shows when the day was opened from there.
- Daily check: "Suggest" is greyed out when it would add nothing, and can bring back goal time you removed from the day.
- Settings, "Notifications": the hint now says push notifications are not built yet.

### Removed
- Settings: "When to plan ahead". Before 20:00 the Daily check plans today, after that tomorrow.
- The extra points for planning ahead.
- Test notes under the games, on Rewards and on the bedtime screen.
- Separate sound packs in Rewards and Settings: sounds come with the tile theme.

### Fixed
- Settings: "Remove sent plans" finds all planned blocks in Google Calendar and says how many it removed. Dates sent from Plans stay.
- Settings: the rewards example uses the names of your theme.

## [v0.13] - 2026-12-25
### Added
- Daily check: a second step "Plan" lists bedtime and wake-up differences, new dates and unplanned time. A tap opens that day in Plans, with "← Daily check" to come back.
- Goals: on your plan-week day, a "Last week" step shows each goal with the tapped time and a Keep / Reduce / Grow label. Change the goal there, or tap "Use tapped time" for the average of the last 4 weeks.
- Goals: every goal has a switch "Only this week". On: the change counts for this week only. Off: it counts from this week on; earlier weeks keep their old goals.
- Goals: "Reset all" at the end of the page sets the week shown back to last week's goals (the starting goals while no earlier week is saved). Tap twice; one Undo brings everything back.
- Settings → Data & calendar → "Remove sent plans": deletes the activity blocks sent to Google earlier and keeps the dates you added.
- Settings → Data & calendar → "Show all-day events".
- Tap screen: "Change" also shows while a bedtime card is open.
### Changed
- The Work goal calculates itself each week from the Work blocks of the week's day types; days off lower it.
- Goals under Musts go down on days whose day type lacks their blocks.
- "Suggest" in Goals changes only the week shown.
- Goals, "Per day": rows and bars show today.
- With "Autofill days" off, regular goals under Musts are still filled in.
- "Show changes" says what changed from which value to which.
- Goals: bigger "Per day" / "Per week" buttons; "Categories & activities" is below Sleep.
- Calendar: tapping a day type changes the day at once.
- Check-in and Checkout are now one name: "Daily check". "When to plan ahead" moved to Settings → "Daily check & rewards".
- Daily check: "Plan for tomorrow saved" also counts when the Plan step is done; its "plan it" link is gone.
- Daily check: the closing button sits at the end of the page.
### Removed
- "Also add my plans to the calendar": only dates you add in Plans go to Google.
- The ✕ on all-day events; events hidden with it show again.
### Fixed
- Changing the goal of a category without activities no longer changes past weeks.

## [v0.12] - 2026-12-23
### Added
- All-day events from your Google calendar (birthdays, trips) come in with the normal sync. Plans → Days shows their titles above "Wake up", with ✕ to hide one on that day; the Calendar marks the date. They take no time and change no plan or goal.
- Settings → Data & calendar → "Public holidays" (off until you choose a country): holidays show by name and run on the day type Holiday, unless you gave the date its own day type. Past days never change.
- Privacy: when public holidays are switched on, the chosen country and region (plus language and dates) are sent to the free service OpenHolidays (openholidaysapi.org).
- Tap screen: a small "Check-in?" or "Check-out?" button beside the big tile when a check is due. It goes when the check is done, or when the new day starts.
- Plans → Days: a "Check-in" / "Check-out" button at the top of Today, with ✓ when done.
- A small "Done" bar above the navigation shows how many changes you made since the last "Done" (Settings, Categories, Days, Goals, Calendar, Templates, Journey). The changes stay when you leave the page.
- Settings has its own button (gear) in the bottom bar, in the place of More.
- Settings → "⋯ More" holds Categories, Check-in, Feedback & bugs, Journey, Rules and Tour. The phone's back button leads back.
- Plans → "Open Settings" scrolls to the work hours.
- At the end of each of these pages: "Undo (n)" takes back one change of the last "Done", "Undo all" takes back all of them, "Show changes" lists them.
- Settings: "Reset all" at the end of the page. Tap twice; one Undo brings everything back.
- Calendar: "Reset all" puts the dates of the month on screen, from today on, back to their default day; a tapped date has its own "Reset all". Tap twice; one Undo brings everything back.
### Changed
- Tap screen: all four tile columns fit on narrow phones; no empty line on the bedtime cards.
- A tile tapped by mistake is now also replaced when you choose the right one with Pick, within "Minimum time per tap"; the unplanned time counts from the mis-tap, even if the picked tile is never tapped.
- Tap screen: no countdown bars any more. Every wait is now 10 minutes and still happens by itself; the planned next tile follows "When I forget to tap".
- Sleep screen: one Undo, with no time limit, until your wake-up time, also after closing the app.
- Feedback opened from Settings → More preselects the screen you were on before Settings.
- Sleep card, Regular: a short night no longer lowers that night's or the week's goal.
- Sleep card, Regular and Fixed: finished nights are red when short of the goal, the Sleep colour up to your ideal sleep time and blue 5 min or more above it, with the difference in words.
- Days, Calendar and Templates save every change at once, like the other pages. Changes left unaccepted by the old version are saved at the first start.
- "Also add my plans to the calendar" now sends changed days when you tap "Done", and also when you leave the page without it.
- Calendar: a date without its own day type looks like a painted one (colour and emoji or short name).
- Calendar: paint mode ends with the "Done" bar, and everything painted in one go is one Undo step.
- Undo works for up to 200 changes (was 20).
### Removed
- Tap screen: the Undo button. Use "Change" instead.
- Settings: the four "Bar lengths" rows.
- The More button in the bottom bar. Goals is in Plans; Settings and Sync are on the Settings tab.
- Settings: "Setup questions" and "Show the tour again" (now Journey and Tour under More).
- Calendar: the button "Default days".
- "Accept changes", the question "Save your plan?" when leaving Plans, "Reset all" in the Settings header and the "reset section" links.


## [v0.11.011] - 2026-12-23
### Added
- Goals: a Sleep card below Wants. It shows the 7 nights of the week (planned and tapped), a goal per day or per week, the goal types Regular, Fixed and Open ended, naps, short nights and what the time went to. With Regular you can give a single planned night its own goal. Sleep is not part of the category sums or the week budget.
- Settings → Day & sleep: "Ideal sleep time" (8 h at first, half-hour steps, kept inside the sleep range).
- Goals: with sleep type Regular, "Suggest" now also moves bedtimes (never a wake-up), so each coming night is as long as its goal, at most your ideal sleep time. Bedtimes you set by hand stay and are marked "set by hand". Changed nights are outlined and show the bedtime from before; one Undo takes everything back.
- Settings → Day & sleep: switch "Suggest may use sleep time" (off at first). On: when the week is still too full after Wants and Needs, later bedtimes give time, never below your sleep range.
- Sleep goal type Fixed now plans every night with the goal length, from the day you choose it: the wake-up stays and the bedtime follows. In Days, changing the bedtime moves the next wake-up, and changing that wake-up moves the bedtime; a change that would cut into something locked is refused with one line. When something locked ends after the bedtime, the night is shorter and the Sleep card says what is in the way. The tap screen, Overviews, Rewards and Calendar use the same bedtime. Your saved bedtimes are kept and come back with Regular or Open ended.

### Changed
- Settings, Goals and Categories save every change at once, so their bottom bar now says "Saved" with the number of changes you can undo, and has no "Accept changes" button any more. Undo all goes back through every step of this visit (at most 20).
- Goals: "Suggest" now marks the week as done by itself when nothing is over ("Every hour has purpose"). One Undo takes all of it back.

### Fixed
- Names of people were taken out of the notes in the older public design pages and the feedback page; nothing you see in the app changes.
- A lowest goal that only one week has (for example 48 h of Work in a week with a Work Sunday) is no longer saved as your goal: other weeks keep their own goal.
- Suggest adds no time to a goal that is below what this week already holds (locked parts, calendar dates, Work hours).
- Goals "Per day": Work shows your saved weekly goal divided by your workdays, never below your Work hours per workday, the same in every week.
- Days with sleep type Fixed: a locked part with a time range (for example breakfast 08:15–09:00) now stops a later wake-up only at its latest possible start.
- Tap screen: the morning question about sleep now uses yesterday's own bedtime.
- A week without any Work day now says on the Work card that there is no lowest Work goal.
- Calendar: a date without its own day type shows that default type's emoji or short name, faded. A pink date number now means the date runs on Weekend (also in the week strip in Days).

## [v0.11.008] - 2026-12-22
### Changed
- Your workdays in Settings now decide each date's day type, also for dates that were saved earlier with the default type. A date you gave a day type yourself (in Calendar or Days) keeps it.
- Goals shows a quiet line under the Work goal when it is above your work hours, for example "5 h above your work hours (8 h × 5 = 40 h)". More work is allowed; there is no warning.

### Fixed
- The Work goal can no longer be set below your work hours (Work hours per workday × the workdays of that week) when your day types have no locked Work time. Holidays and days off in that week don't count. With "No fixed hours" there is still no lowest Work goal.
- Ticking Saturday in Workdays now raises the lowest Work goal to 48 h (8 h × 6), and a lower Work goal rises to it.
- Names of people were taken out of the app's notes in the code; nothing you see changes.

## [v0.11.007] - 2026-12-22
### Added
- Settings → Plans has a new row "Workdays": tick the days you work (Mon–Fri at first). Days without their own day type follow it (Workday on ticked days, Weekend on the others), also "Fill in default days" in Calendar.
- "Work hours per workday" has a new choice "No fixed hours" for freelance or changing hours: Work then has no locked time and no lowest weekly goal; you set Work per week in Goals.

### Changed
- The lowest weekly Work goal is now Work hours per workday × your workdays (for example 8 h × 6 days = 48 h).
- In the Goals "Per day" view, Work shows and saves per workday: 8 h per day with 5 workdays = 40 h a week (other categories still use × 7). With "No fixed hours" Work shows "Set Work per week" there.
- A category's weekly goal is now the total that its activities share. More time for one activity uses the free part of the goal first, then the goal goes up; the other activities keep their time. The "More time for one activity comes from" switch is gone from the tiles; the Settings choice is still used when a goal is set lower and by "Keep".
- Settings shows a small "default" label on each setting that is at its default value, instead of a yellow dot on changed ones.
- "＋ Add" in Goals no longer offers Work when you already have the Work tile.

### Fixed
- Setting a Work activity to 6 h in the Per day view no longer drops it to 5 h 45 with "Can't go higher", and the Work total keeps the value you typed.
- Typing more than 24 h in the Per day view no longer makes huge totals (like 176 h); the app asks for one day's time instead.
- Typing 8 h for Work in the Per day view no longer gives 56 h (it used × 7 instead of × workdays).
- Typing a Work goal below the locked minimum snaps back to the minimum and the message says how it is worked out: Work hours per workday × workdays.

## [v0.11.006] - 2026-12-22
### Added
- Settings has a "Reset all" button at the top; it can be undone from the bar. The "N changed" count is gone.

### Changed
- Every category can have its own weekly total, for example Work 40 h. Activities without their own time share it and are only for tapping. Tapped time above the total shows as overtime.
- The Undo / Accept bar in Settings now sits at the end of the page like on every other screen, with Undo all and a list of changes, and shows every change you make.
- "Work hours" in Settings is now "Work hours per workday".

### Fixed
- A weekly goal over 24 h that you type in Goals is kept (it was cut to 24 h, so Work fell back to its locked minimum). Below the locked minimum the app now says why.
- A second "Work" tile with Production is merged into the one Work tile when the app opens. No time is lost.
- Text on every screen can no longer be selected, so tapping an explainer no longer opens the phone's search bar. Input boxes still can be selected.

## [v0.11.005] - 2026-12-22
### Added
- Settings shows Undo and Accept all at the bottom after a change.
- Activities without a goal time show in Goals at 0 h inside their category; "Edit in Goals" in Categories opens Goals at that activity.
- The Buffer has its own time box with − / +.

### Changed
- Goals has no sliders any more: times change only with the boxes and − / +.

### Removed
- The "Show numbers" setting: times always show.

### Fixed
- A time typed into a Goals box stays after pressing OK or tapping elsewhere.
- Labels in Goals no longer get selected as text on a tap.

## [v0.11.004] - 2026-12-22
### Added
- Suggest shows on every day that still has time left to plan.
- Day types set to None also show the tick list, so Suggest knows what to fill.

### Changed
- Suggest fills only the categories and activities ticked for that day type.
- Categories shows each activity's goal as a line of text with an "Edit in Goals" button; goal times are changed in Goals only.
- With "Show numbers" on, the activity bars in Goals are progress bars only; with it off, a bar is dragged only by its knob and swiping up or down scrolls the page.

### Fixed
- Goal time boxes show a Done key on phone keyboards and keep exactly the value typed.

## [v0.11.003] - 2026-12-21
### Added
- Each day type can fill in all, only chosen or no activities by itself (Autofill in Templates).

### Changed
- Goals and Categories can show goal times per day or per week; goals with an end date show the total until that date.

## [v0.11.002] - 2026-12-21
### Changed
- After Change and Accept, the last activity you entered keeps running.
- Remove is a button next to the Move to dropdown in Categories.

### Fixed
- Changing a day's type on the calendar now shows on the Days tab at once.
- Refreshing the Tap screen no longer flashes the default theme.

## [v0.11.001] - 2026-12-21
### Added
- Time boxes and a matching slider for activities in Goals and Categories.

### Changed
- Goals use the same fold-out and goal type buttons as Categories.

## [v0.11] - 2026-12-21
### Changed
- The calendar legend shows a short name in quotes before the full name.
- Removing an activity keeps its tapped time in an archive.

### Removed
- The picture choice in day types.
- The overdue message on the Tap screen.

## [v0.10.001] - 2026-12-21
### Added
- Type-in times and fold-out rows for activities, with rename and remove inside.

### Changed
- Calendar day cells have a fixed width; day types use a short name, an emoji or just a colour.

### Fixed
- Cancelling a picked chain goes back to the tile that was running before.

### Removed
- The running-tile line on all screens.

## [v0.10] - 2026-12-20
### Added
- Change what you tapped: Undo for 10 minutes, then Change for up to 4 hours.
- Undo after tapping sleep.
- Sleep and the stuck tile can be picked when you come back to the app.
- Sync now button for calendar sync.
- Exact times in plans, in 5-minute steps.
- Undo and Accept changes on the Tap screen, like in Plans.
- Change can set a single activity, not only its category.

### Changed
- The Tap screen is more compact, with bigger Pick and Correct buttons and a quick way to add an activity.
- Plans keep only the days row and time left fixed; the undo and plan buttons moved to the end of the page.
- Long untapped stretches are handled as unplanned time and left out of reflection.
- Wake-up and bedtime no longer move each other; sleep is a range of 5 to 10 hours.
- Change and Pick can't be pressed at the same time and show when they are active.
- The undo bar hides itself after about 10 seconds.
- The undo bar stays at the bottom of the page.
- The time-left box in Plans is smaller, with the day type on the same line.
- Change is always shown on the Tap screen.
- All themes are unlocked by default.
- Chains are hidden in a fold-out section.
- Only chains that start with the selected category are shown, below the activities, and a picked chain can be cancelled.
- Accept has the same pressed look as Pick.
- The Undo button on the Tap screen shows for 10 seconds.

### Fixed
- Bedtime messages now use your local time zone.
- The activity list on the Tap screen shows the add entry again.
- Tapping a chain no longer changes the list of chains under your finger.
- Goals show the real default work time.

### Removed
- The running-tile line at the bottom of Plans.
