/* ================= Home greetings: the line under "Welcome Back" ================= */
// Picked from the lines for the time of day, with the day of the week and a few dates mixed in.
// {time} and {day} are filled in when the line is shown.
const GREET_SLOTS: { until: number; lines: string[] }[] = [
  // Midnight to 5am
  { until: 5, lines: [
    'Up late coding session?',
    'Burning the midnight oil?',
    'The bugs come out at night.',
    'Quiet hours, clear head. Let’s build.',
    'Night owl mode: engaged.',
    'Everyone else is asleep. Perfect time to ship.',
    'One more commit before bed?',
    'The best ideas show up after midnight.',
    'Late night, fresh coffee, open editor.',
    'Still at it? Respect.',
    'Midnight refactor, anyone?',
    'The world is quiet. Your code doesn’t have to be.',
    'Couldn’t sleep either?',
    'Moonlight and merge conflicts.',
    'Just you, the cursor and the stars.',
    'Night shift starts now.',
    'Is it late or early? Either way, let’s code.',
    'Sleep can wait for the next release.',
    'Pull up a chair, the night is young.',
    'Small hours, big ideas.',
    'The servers never sleep, and tonight neither do you.',
    'Insomnia, meet productivity.',
    'Shh, the bugs are asleep. Sneak up on them.',
    'Deep night, deep focus.',
    'Up past bedtime again?',
    'Hacking the night away?',
    'A {time} idea that couldn’t wait?',
    'It’s {time}. Do you know where your semicolons are?',
    'No meetings, no pings, just code.',
    'The dark theme finally matches the sky.',
    'Graveyard shift, but make it creative.',
    'Late enough that the tests feel optimistic.',
    'Night mode for you and the editor.',
    'The stars are out and so is your terminal.',
    'One small fix, then sleep. Probably.',
    'You, a keyboard and the hum of the fridge.',
    'Fewer distractions, more flow.',
    'Chasing a bug into the small hours?',
    'Can’t stop thinking about that function?',
    'The midnight build is the best build.',
    'Owls write the cleanest code. Allegedly.',
    'Lights low, focus high.',
    'Time to ship something before sunrise.',
    'Late night commits hit different.',
    'The hours nobody else is using are all yours.',
    'Tonight’s quest: one green test run.',
    'Grab a snack, it’s going to be a good one.',
    'When the house sleeps, the code wakes up.',
    'This is the hour legends are coded in.',
    'Moon’s up. So’s your editor.',
    'Brain says sleep, code says one more line.',
    'Midnight snack and a fresh branch?',
    'The night belongs to the builders.',
    'Hello, fellow creature of the night.',
    'Can’t sleep? Compile.',
    'Some of the best bugs get squashed at {time}.',
    'Nobody will notice if you rewrite it all now.',
    'Night sessions are where the magic happens.',
    'Silence is the best pair programmer.',
    'The inbox is asleep. Enjoy it.',
    'Running on moonlight and curiosity?',
    'Late, but never too late to build.',
    'The quietest commits are the boldest.',
    'Tomorrow’s you will thank tonight’s you. Maybe.',
    'Pajamas on, editor open.',
    'Still awake? Let’s make it count.',
    'Do one thing well, then go to bed.',
    'Dreaming in code already?',
    'The night is long and the backlog is short. Hopefully.',
    'A lantern for the night: your cursor.',
  ] },
  // 5am to 8am
  { until: 8, lines: [
    'Early bird gets the clean build.',
    'Up before the sun?',
    'Coffee’s brewing, code’s loading.',
    'Fresh day, fresh branch.',
    'Rise and compile.',
    'The quietest morning hours are yours.',
    'Up early, or never went to bed?',
    'Dawn patrol: reporting for duty.',
    'Sunrise and a blank file. Lovely.',
    'Get a head start before the world wakes up.',
    'First light, first commit.',
    'Rise and grind. Gently.',
    'Before the meetings start, let’s build something.',
    'Morning, early riser.',
    'The day is wide open.',
    'Start the day with a win.',
    'Morning mist, clear mind.',
    'Early hours, sharp focus.',
    'Beat the rush, open a project.',
    'The birds are up and so are you.',
    'A quiet {day} morning to get ahead.',
    'It’s {time}. Plenty of day left to build.',
    'Breakfast and a bug fix?',
    'The sun’s barely up and you already have plans.',
    'Fresh coffee, fresh ideas.',
    'Let’s make the most of these quiet hours.',
    'Early start, early ship.',
    'Morning light, clean code.',
    'Some people do yoga at dawn. You do refactors.',
    'The inbox can wait. The code can’t.',
    'Warm up with something small.',
    'Wake up, pull, build.',
    'You’re ahead of schedule already.',
    'What will you build before lunch?',
    'Morning has broken. Hopefully the build hasn’t.',
    'Early commits set the tone for the day.',
    'Eyes open, editor open.',
    'The day starts here.',
    'Nothing beats a sunrise standup with yourself.',
    'Good morning, early builder.',
    'A head start is the best start.',
    'Quiet streets, loud ideas.',
    'Up with the sun and ready to ship.',
    'The best hour for deep work is now.',
    'Let’s get something done before the coffee goes cold.',
    'First things first: open a project.',
    'Morning fog clears faster with good code.',
    'Ready to make today count?',
    'The early hours remember who showed up.',
    'Pick a task and knock it out.',
    'An early start for an ambitious day.',
    'A sunrise session sounds perfect.',
    'Fresh mind, fresh eyes on that bug.',
    'Daybreak deploy?',
    'Time for the first green checkmark of the day.',
    'Stretch, sip, start.',
    'The day is a blank canvas.',
    'Early and eager, we like it.',
    'Before everyone else logs on, let’s build.',
    'Rooster’s crowing, compiler’s going.',
    'Make your bed, then make something cool.',
    'Toast, coffee, code.',
    'Today’s todo list looks beatable.',
    'Morning! Let’s get the gears turning.',
    'Up before your alarm?',
  ] },
  // 8am to noon
  { until: 12, lines: [
    'Good morning! What are we building?',
    'Morning! Ready to dive in?',
    'Coffee in hand? Let’s go.',
    'A fresh morning for fresh code.',
    'Morning standup: just you and your ideas.',
    'Let’s make this morning productive.',
    'The day’s just getting started.',
    'What’s first on the list today?',
    'Plenty of morning left to get things done.',
    'Mornings are for momentum.',
    'Rise, shine and ship.',
    'Let’s knock out something big before lunch.',
    'Second coffee? Good call.',
    'The morning flow is the best flow.',
    'A good {day} morning for building.',
    'It’s {time}. Perfect time to dig in.',
    'Morning brain is the sharpest brain.',
    'Today feels like a good day to ship.',
    'Let’s turn ideas into commits.',
    'Bright morning, bright ideas.',
    'Time to tackle that tricky function.',
    'Your morning to-do list awaits.',
    'Morning! The editor missed you.',
    'Tackle the hardest task while you’re fresh.',
    'Sunshine and syntax.',
    'A productive morning makes a happy afternoon.',
    'Fresh focus for a fresh day.',
    'Morning! Let’s make something great.',
    'Ready to crush some bugs?',
    'Grab a coffee and pick a project.',
    'The best time to start is now.',
    'Mid-morning momentum, let’s keep it rolling.',
    'Get into the zone before lunch.',
    'This morning has your name on it.',
    'Let’s build something worth a lunch break.',
    'Morning! Your projects are right where you left them.',
    'Today’s a good day to refactor.',
    'Make the morning count.',
    'One task at a time, starting now.',
    'Morning! The terminal’s warmed up.',
    'Pick up the thread from yesterday?',
    'New day, new features.',
    'Code with the morning sun.',
    'Brew, build, repeat.',
    'Let’s get the first PR out the door.',
    'Plenty of daylight for big ideas.',
    'Start strong, finish stronger.',
    'Morning clarity is a superpower.',
    'Ideas are freshest before noon.',
    'Time to get things moving.',
    'Hello, morning builder.',
    'A clear morning for clear code.',
    'Let’s put the morning to work.',
    'The coffee kicked in. Let’s go.',
    'Small steps this morning, big wins this afternoon.',
    'Morning! What’s the plan?',
    'Your best work starts this morning.',
    'Let’s turn this morning into progress.',
    'Ready when you are this morning.',
    'Deep work hours are here.',
    'Today’s first breakthrough is waiting.',
    'Plenty of time before lunch to ship something.',
    'Good morning! Let’s write some good code.',
    'The morning sprint begins.',
    'Fresh start, full speed.',
    'Morning light makes bugs easier to spot.',
    'The day’s yours. Let’s use it.',
  ] },
  // Noon to 2pm
  { until: 14, lines: [
    'Lunch break coding session?',
    'Coding through lunch again?',
    'Midday check-in: how’s the build?',
    'Half the day done, the best half to go.',
    'Sandwich in one hand, keyboard in the other?',
    'Noon already? Time flies when you’re shipping.',
    'A quick lunchtime fix?',
    'High noon. Draw your keyboard.',
    'Refuel, then refactor.',
    'Midday momentum, let’s keep it going.',
    'Lunch and a little light coding?',
    'It’s {time}. Snack break or code break?',
    'The sun’s overhead and so are your ambitions.',
    'Lunchtime side project?',
    'A midday push to finish the morning’s work.',
    'Eat, then ship.',
    'Halfway through {day}. Let’s make it count.',
    'Don’t forget to eat between commits.',
    'Midday is a great time for a quick win.',
    'Time for a lunchtime merge?',
    'Pick up where the morning left off.',
    'Noon is the new morning.',
    'A bit of code with your lunch?',
    'Recharge and get back to it.',
    'Midday clarity, let’s use it.',
    'Lunch hour hacking?',
    'Back from lunch and ready to build?',
    'Full stomach, fresh focus.',
    'A sunny midday session.',
    'The day’s at its peak. So are you.',
    'Quick break, quick commit.',
    'Lunch is sorted, what about the bugs?',
    'Squeezing in some code before the afternoon?',
    'Midday is perfect for a small feature.',
    'Grab a bite, grab a branch.',
    'Noon status: ready to build.',
    'Half day down. Plenty of build time left.',
    'Lunch break, or code break?',
    'The afternoon starts with a good lunch and a better commit.',
    'Midday re-boot.',
    'Back at the desk? Let’s go.',
    'Lunch, coffee, code. In that order.',
    'A midday sprint before the slump.',
    'Feeding the coder, then the compiler.',
    'Keep the morning’s streak alive.',
    'Lunchtime is code time.',
    'A little lunchtime magic?',
    'Sun’s high, spirits higher.',
    'Middle of the day, middle of the flow.',
    'Ready for the second half?',
    'Hope lunch was good. Let’s build.',
    'Crumbs on the keyboard means it’s a good session.',
    'The afternoon is almost here. Get a head start.',
    'Midday and the editor’s warm.',
    'Noon is the perfect time for a quick review.',
    'Lunch done? Let’s pick up the pace.',
    'Plenty of afternoon ahead of you.',
    'Snack-powered coding session?',
    'Midday, mid-feature, let’s finish it.',
    'Recharged and ready?',
    'Time for a lunchtime breakthrough.',
    'A midday commit keeps the bugs away.',
    'Feeling fresh after lunch?',
    'The midday stretch starts now.',
    'Lunchtime ideas are the best ideas.',
  ] },
  // 2pm to 5pm
  { until: 17, lines: [
    'Afternoon slump? Let’s beat it.',
    'Good afternoon! Back at it?',
    'Afternoon coding session?',
    'Time for an afternoon push.',
    'Three o’clock coffee and a code review?',
    'The afternoon is perfect for finishing things.',
    'Let’s wrap up that feature before dinner.',
    'Afternoon focus mode: on.',
    'The second wind has arrived.',
    'An afternoon well spent starts here.',
    'Halfway to the evening, let’s keep building.',
    'It’s {time}. Still plenty of day left.',
    'A {day} afternoon full of possibilities.',
    'Time to turn that idea into a PR.',
    'Afternoon tea and terminal?',
    'Need a pick-me-up? Ship something.',
    'Afternoons are for polishing.',
    'Let’s close a few tickets this afternoon.',
    'Push through the afternoon dip.',
    'Late afternoon light, clean commits.',
    'Afternoon! What’s left on the list?',
    'Finish strong this afternoon.',
    'The home stretch of the workday.',
    'A few more hours of good code.',
    'Afternoon brain needs a good project.',
    'Back for the afternoon shift?',
    'Golden hour is coming. Ship before it.',
    'Snack break, then back to building.',
    'Time to tidy up the morning’s work.',
    'The afternoon is young.',
    'Steady afternoon progress.',
    'Let’s finish what we started.',
    'Sunny afternoon, sunny build.',
    'The day’s winding down, but not yet.',
    'An afternoon to remember?',
    'Afternoon bugs don’t stand a chance.',
    'Refill the coffee, reopen the project.',
    'A good afternoon for a big refactor.',
    'Afternoon! Ready for round two?',
    'Make the afternoon count.',
    'Clear the backlog before the day ends.',
    'Write some tests while the sun’s out?',
    'Plenty of afternoon to tinker.',
    'One last push before evening.',
    'Ready to ship by dinner?',
    'Afternoon flow, here we come.',
    'The best hours for deep work, part two.',
    'Wake up that sleepy afternoon brain.',
    'Afternoon is when good ideas mature.',
    'Let’s get a few green checks before five.',
    'Hello, afternoon builder.',
    'Momentum carries into the afternoon.',
    'Let’s squeeze a feature into this afternoon.',
    'Afternoon calm, steady hands.',
    'The day’s not over yet.',
    'Time to land that PR.',
    'Afternoon rays, focused days.',
    'Cruise into the evening with a clean build.',
    'Let’s make this afternoon productive.',
    'A quiet afternoon for loud ideas.',
    'Pick a bug, any bug.',
    'Turn the afternoon into progress.',
    'Afternoon check-in: how’s the code?',
    'Shake off the slump with something fun.',
    'The afternoon sprint starts now.',
    'Keep the streak going this afternoon.',
  ] },
  // 5pm to 8pm
  { until: 20, lines: [
    'Evening side project time?',
    'Good evening! What are we building tonight?',
    'Clocked out of work, clocked into code?',
    'Golden hour coding session.',
    'Evening is for passion projects.',
    'Dinner first, or code first?',
    'The day’s winding down. Your ideas aren’t.',
    'Sunset and syntax.',
    'A relaxing evening build?',
    'Evening! Time for the fun stuff.',
    'Let’s end the day on a high note.',
    'It’s {time}. The evening is yours.',
    'A cozy {day} evening for coding.',
    'After-hours hacking?',
    'Evening wind-down with a good project.',
    'Unwind with some code.',
    'The best side projects start in the evening.',
    'One more feature before dinner?',
    'Evening flow, nice and easy.',
    'Time to build something just for you.',
    'Sun’s setting, editor’s glowing.',
    'Evening light, light refactors.',
    'Wrap up the day with a clean commit.',
    'Your evening, your rules.',
    'Golden hour for golden ideas.',
    'Evening tinkering session?',
    'Put the day’s ideas into code.',
    'Kick back and build something.',
    'The commute’s over. Let’s code.',
    'A calm evening for focused work.',
    'Evening! Your projects missed you.',
    'Time to work on that idea you had at lunch.',
    'Dinner’s cooking, code’s compiling.',
    'Evening session, no meetings allowed.',
    'Let’s make tonight productive.',
    'Sunset deploy?',
    'Finish the day the way you want.',
    'Evening is when the side quests begin.',
    'Some evening hacking before the night?',
    'The evening shift has arrived.',
    'A quiet evening with your favorite project.',
    'Close the day with a green build.',
    'Twilight coding session?',
    'Evening! Pick up where you left off.',
    'Dusk is a good time for a fresh branch.',
    'Let’s build something fun this evening.',
    'After dinner, after hours, all yours.',
    'An evening well coded.',
    'Ready for an evening of building?',
    'The sun’s down, the screen’s up.',
    'Evening hours, creative powers.',
    'Make tonight the night it ships.',
    'Settle in for an evening session.',
    'Let’s squash one more bug before dark.',
    'Evening calm, steady progress.',
    'Wind down by winding up a feature.',
    'The night is coming, the code is flowing.',
    'Evening plans: code and maybe snacks.',
    'Your evening project awaits.',
    'Long day? Let’s make it a good finish.',
    'Evening glow, coding flow.',
    'Fun project tonight?',
    'Time for some evening experimenting.',
    'Free time is the best time to build.',
    'A sunset session to end the day.',
  ] },
  // 8pm to midnight
  { until: 24, lines: [
    'Night coding session?',
    'Settling in for the night?',
    'Good evening, night owl.',
    'The night is young and so is your branch.',
    'Late evening, deep focus.',
    'Night falls, ideas rise.',
    'Cozy night in with your code?',
    'Tea, blanket, terminal.',
    'One more feature before bed?',
    'Night mode: activated.',
    'The quiet hours are starting.',
    'It’s {time}. A good hour for deep work.',
    'A {day} night of building.',
    'Starry night, steady code.',
    'The house is quiet, the editor’s open.',
    'Night sessions bring out the best ideas.',
    'Not sleepy yet?',
    'Wind down with one last commit.',
    'Bedtime can wait a little.',
    'Moon’s rising, so is your commit count.',
    'Late night inspiration strikes again?',
    'Let’s build something before bed.',
    'A peaceful night for coding.',
    'Owl hours begin.',
    'Couch, laptop, code.',
    'Nighttime is prime time for side projects.',
    'Late enough for focus, early enough for fun.',
    'Lights low, ideas bright.',
    'Fewer pings, more progress.',
    'Night’s here. The editor’s ready.',
    'An evening that turned into a coding night?',
    'Under the stars, over the bugs.',
    'Pajamas and pull requests.',
    'A late build before lights out?',
    'The night shift is here.',
    'Calm night, clear code.',
    'Night thoughts, turned into commits.',
    'Can’t switch off? Let’s code.',
    'One last bug before sleep.',
    'The world’s winding down. You’re winding up.',
    'Quiet night, loud keyboard.',
    'A little night coding never hurt anyone.',
    'Time for some late-night tinkering.',
    'The best debugging happens at night.',
    'Let’s close the day with a clean build.',
    'Midnight’s coming. Let’s ship before then.',
    'Snuggled up with your side project?',
    'Night is the best pair programmer.',
    'Dark outside, dark theme inside.',
    'The stars are out. Let’s build something stellar.',
    'Hello, night builder.',
    'Late evening, last push.',
    'Time to write the code you dreamed about.',
    'An hour or two of quiet coding?',
    'Late-night ideas deserve a branch.',
    'Nighttime flow incoming.',
    'Let’s finish the day strong.',
    'The night’s just getting started.',
    'A quiet commit before bedtime.',
    'Night falls and the code calls.',
    'One more test, then bed. Promise?',
    'Your nightly coding ritual awaits.',
    'Moonlit merge?',
    'Late night, light heart, good code.',
    'Get comfy, it’s coding time.',
    'Night calm for big thinking.',
  ] },
];
// More lines per slot, in the same order as GREET_SLOTS.
const GREET_MORE: string[][] = [
  // Midnight to 5am
  [
    '{time}. Snack, sleep, or ship?', '{time}. Still going strong?', '{time} and wide awake?', 'It’s {time}. Bed or one more bug?',
    '{time}. The perfect hour for a sneaky refactor.', '{time} already? Time flies at night.', '{time}. Water, not more coffee.',
    'It’s {time}. Who needs sleep anyway?', '{time}. The quietest commit of the day.', '{time}. Midnight snack run first?',
    '{time} and the house is silent.', 'It’s {time}. Your future self wants you in bed. Ignore them?', '{time}. Debugging by moonlight.',
    '{time}. One more test run?', '{time}. Everyone’s offline but you.', 'It’s {time}. Still in the zone?', '{time}. Night owl status: confirmed.',
    '{time}. Cereal or compile?', '{time}. Let’s make it worth staying up.', '{time}. Time for a stretch?', 'It’s {time}. The bugs think you’re asleep.',
    '{time}. Pushing code while the city sleeps.', '{time}. Quick fix or deep dive?', '{time}. A good time to save your work.',
    'It’s {time}. How’s the coffee holding up?', '{time}. The night is still young-ish.', '{time}. Tea or the terminal?', '{time}. Late but locked in.',
    '{time}. Commit now, explain tomorrow.', 'It’s {time}. Your bed called. It misses you.', '{time}. Just one more line, right?',
    '{time}. The stars are watching you code.', '{time}. Toast or tests?', '{time}. Deep focus hours.', 'It’s {time}. Fix it now or dream about it later?',
    '{time}. Peak owl hours.', '{time}. Keep it quiet, the neighbours are asleep.', '{time}. Rest your eyes for a minute?', '{time}. Building something legendary?',
    'It’s {time}. Sleep is overrated, said every coder ever.', '{time}. Last call for big ideas.', '{time}. Instant noodles and inline functions?',
    '{time}. What’s keeping you up?', '{time}. Even the compiler is yawning.', 'It’s {time}. Wrap up or power through?', '{time}. Late night, clean diff.',
    '{time}. Ship it or sleep on it?', '{time}. Your keyboard is the only sound.', '{time}. A late one, huh?', 'It’s {time}. Hydrate, then iterate.',
    '{time}. Too late for meetings, perfect for code.', '{time}. Midnight merge window open.', '{time}. Chips or a quick nap?',
    '{time}. Ideas don’t keep office hours.', 'It’s {time}. Blink twice if you need sleep.', '{time}. Night mode, full power.', '{time}. Code now, coffee later.',
    '{time}. Sleepy or sharp?', '{time}. Just you and the glow of the screen.', 'It’s {time}. A bug fix would be a nice bedtime story.',
    '{time}. The world can wait till morning.', '{time}. Still compiling thoughts?', '{time}. Push through or pack it in?', '{time}. Stretch those fingers.',
    'It’s {time}. Plenty of night left.', '{time}. Silent hours, steady progress.', '{time}. Snooze button or save button?',
    '{time}. Let’s land one thing before sleep.', '{time}. Late-night genius at work.', 'It’s {time}. Moon check: still up.',
    'The moon is your only coworker tonight.', 'Coding by lamplight?', 'Night time is debug time.', 'Nothing like a 3 a.m. eureka.',
    'The fridge hum is your soundtrack.', 'Sleep is just a long build step.', 'Your dreams can wait, your code can’t.', 'Wide awake and full of ideas?',
    'Tiptoe past the bugs.', 'Who needs a sunrise when you have syntax highlighting?', 'The night crew has arrived.', 'Dark hours, bright screen.',
    'Your bed is jealous of your editor.', 'Late night sparks, early morning commits.', 'Night falls, focus rises.', 'This is where the side project grows.',
    'The calmest part of the day is now.', 'Code like nobody’s watching. Because nobody is.', 'Go on, rename that variable. No one will know.',
    'The best focus has no notifications.', 'Somewhere, a server is awake too.', 'Night hacking, day bragging.', 'Restless mind, ready keyboard.',
    'Even the cat’s asleep.', 'Too wired to sleep?', 'An all-nighter in the making?', 'Late nights build great things.', 'Hello from the other side of midnight.',
    'Your monitor is the brightest thing for miles.', 'One quiet commit at a time.', 'The night is for the curious.', 'Midnight thinkers welcome.',
    'Bugs fear the night owl.', 'Long night ahead or quick fix?', 'The dark hours have the best ideas.', 'No standup tomorrow? Code on.',
    'Feeling inspired at this hour?', 'Is that a breakthrough or just tiredness?', 'The keyboard clicks echo in the dark.', 'Write it down before the idea fades.',
    'Sleep on it, or code on it?', 'Night owls build the future.', 'Late shift, light snacks, heavy lifting.', 'Quiet night, no excuses.',
    'Every great app had a night like this.', 'Debug now, dream later.', 'Unplug the world, plug into the code.', 'A blanket and a backlog.',
    'The stars approve of your progress.', 'No noise, just you and the logic.', 'Lights off, ideas on.', 'Code under the cover of darkness.',
    'Sleepy eyes, sharp code.', 'Midnight is just another milestone.', 'The world’s asleep, but your ideas aren’t.', 'Night time, prime time.',
    'Hustle under the moon.', 'Brewing ideas past midnight.', 'A night of quiet wins.', 'Rest is important. So is this commit.',
    'Code a little, then sleep a lot.', 'The witching hour of programming.', 'Ghost in the machine? No, just you.', 'Time to wrestle that one stubborn bug.',
    'Your brain clearly has more to say.', 'Insomniac engineering hour.', 'Burning the candle at the keyboard.', 'Late-night logic hits differently.',
    'The calm before tomorrow’s chaos.', 'A late night love letter to your codebase.', 'Twinkle twinkle little build.', 'Keep the lights low and the tests green.',
    'You and the moon, shipping together.', 'Dim the lights and dial in.', 'Let’s see what the night brings.',
  ],
  // 5am to 8am
  [
    '{time}. Coffee or code first?', 'It’s {time}. Early bird mode.', '{time}. Up before the alarm?', '{time}. Sunrise session starting.',
    '{time}. Breakfast or bug fix?', 'It’s {time}. The day is all yours.', '{time}. Fresh brain, fresh branch.', '{time}. Toast and tests?',
    '{time}. Quiet morning, big plans.', 'It’s {time}. Beat the crowd.', '{time}. The sun is barely up.', '{time}. Stretch, then start.',
    '{time}. Cereal or commits?', 'It’s {time}. First coffee of the day?', '{time}. Let’s get ahead today.', '{time}. Morning warmup time.',
    '{time}. The inbox is still asleep.', 'It’s {time}. Way ahead of schedule.', '{time}. Rise and refactor.', '{time}. Dawn deploy?',
    '{time}. Tea or terminal?', 'It’s {time}. Hello, sunshine.', '{time}. Early start, early finish?', '{time}. Grab a bite, then build.',
    '{time}. The quietest office there is.', 'It’s {time}. Eggs or edits?', '{time}. Morning focus incoming.', '{time}. Up and at it.',
    '{time}. A head start on everyone.', 'It’s {time}. Nice and early.', '{time}. Brew first, build second.', '{time}. Sunrise and syntax.',
    '{time}. What’s first today?', 'It’s {time}. Morning, early bird.', '{time}. Did you sleep, or just reboot?', '{time}. Let’s ease into it.',
    '{time}. The birds are singing, the build is compiling.', 'It’s {time}. Plenty of hours ahead.', '{time}. Kettle’s on?',
    '{time}. A quick win before breakfast?', '{time}. First light, first line.', 'It’s {time}. Quiet streets, busy editor.', '{time}. Wake up the terminal.',
    '{time}. Big day ahead?', '{time}. Warm drink, warm build.', 'It’s {time}. The world is still yawning.', '{time}. Oatmeal or optimization?',
    '{time}. Morning brain, best brain.', '{time}. Ahead of the sun.', 'It’s {time}. Let’s make today count.', '{time}. Shower thoughts, now in code.',
    '{time}. Stretch those arms first.', '{time}. Calm before the workday.', 'It’s {time}. Early hours, sharp mind.', '{time}. Time for a morning commit.',
    '{time}. Rise and ship.', '{time}. Before the meetings start.', 'It’s {time}. Golden quiet hours.', '{time}. Up early again?', '{time}. Let’s start small.',
    '{time}. A peaceful start.', 'It’s {time}. Coffee’s calling.', '{time}. Pancakes or pull requests?', '{time}. Wake, pull, build.',
    '{time}. The sky’s turning blue.', 'It’s {time}. Who’s up this early? You are.', '{time}. Good morning, builder.', '{time}. Light snack, light refactor?',
    '{time}. The day is loading.', 'It’s {time}. Early and ready.',
    'The sun is just stretching too.', 'Morning dew, fresh view.', 'You and the sunrise, coding together.', 'Early hours are focus gold.',
    'No pings yet. Enjoy it.', 'A calm start to a big day.', 'Get the hard thing done first.', 'Wake up your ideas.', 'Good things start early.',
    'Morning quiet is the best quiet.', 'Ready, set, compile.', 'Some people jog at dawn. You debug.', 'Early bird, meet clean code.',
    'Start the day with a tidy diff.', 'A sunrise worth coding through.', 'The world is still loading.', 'Brighter skies, brighter code.',
    'Slow sip, sharp mind.', 'Up early with a plan?', 'The morning hush is all yours.', 'Ease into the day with something fun.', 'Fresh air, fresh code.',
    'A new day, a new diff.', 'Let’s put the morning to good use.', 'You beat the sun up today.', 'An early start is half the job.',
    'Plan the day, then build it.', 'Morning rituals: coffee, code, repeat.', 'The calm before the commits.', 'Dawn is a great debugger.',
    'Morning brain is fresh out of the box.', 'Up with the larks.', 'Today’s code starts now.', 'Ideas taste better with breakfast.',
    'Early hours, zero distractions.', 'Clear skies, clear head.', 'Sun’s up, sleeves up.', 'Morning momentum begins.', 'Start slow, finish strong.',
    'A quiet morning to think.', 'Today is a fresh commit.', 'Wake up, warm up, write code.', 'First thing: something fun.',
    'Pour a cup and pick a task.', 'Early, focused, unstoppable.', 'Sunrise on a new feature.', 'The morning is a clean slate.',
    'Let’s make an early dent in the backlog.', 'Rise early, rest easy tonight.', 'Morning sun, steady hands.', 'Early riser, big thinker.',
    'The best part of waking up is a green build.', 'An early start never hurt a project.', 'Light breakfast, light bugs.',
    'The dawn chorus is cheering you on.', 'Let’s get things rolling.', 'Fresh start, open editor.', 'Your early hours are your power hours.',
    'A morning worth remembering.', 'Coffee first, conquest second.', 'The dawn of something good.', 'Wake the code, not the house.',
    'Morning, you dedicated builder.', 'Quiet hours before the noise.', 'Daylight is creeping in, ideas too.', 'Slippers on, editor up.',
    'Mornings like this are made for focus.', 'Get your early wins in.', 'Sun’s rising, so is your productivity.', 'Morning moves, early grooves.',
    'Today’s first chapter starts now.', 'Hello, dawn. Hello, code.', 'Up and ready to ship.', 'Stretch, smile, start.',
    'One early commit makes the whole day better.',
  ],
  // 8am to noon
  [
    '{time}. Second coffee?', 'It’s {time}. Let’s get rolling.', '{time}. Morning flow time.', '{time}. Snack or stretch?',
    '{time}. Plenty of morning left.', 'It’s {time}. How’s the to-do list?', '{time}. Time for a quick win.', '{time}. Coffee or tea?',
    '{time}. Deep work window open.', 'It’s {time}. Ready to dig in?', '{time}. Brunch or bugs?', '{time}. The morning is flying.',
    '{time}. Keep the momentum going.', 'It’s {time}. Lunch is still far away.', '{time}. Feature or fix first?', '{time}. Morning focus at full power.',
    '{time}. A good time for hard problems.', 'It’s {time}. Coffee number two?', '{time}. Let’s ship something before noon.',
    '{time}. Quick break or keep going?', '{time}. The day’s warming up.', 'It’s {time}. Peak productivity hours.',
    '{time}. Time to tackle the tricky stuff.', '{time}. Morning, builder.', '{time}. Water break?', 'It’s {time}. Plenty of time before lunch.',
    '{time}. Croissant or commit?', '{time}. Morning sprint in progress.', '{time}. Fresh focus.', 'It’s {time}. The morning’s yours.',
    '{time}. Refactor time?', '{time}. Let’s close a ticket.', '{time}. Coffee’s kicking in.', 'It’s {time}. Hit the ground running.',
    '{time}. Mid-morning munchies?', '{time}. Time for something ambitious.', '{time}. Review or write?', 'It’s {time}. Sharp and ready.',
    '{time}. Elevenses and edits?', '{time}. Keep that streak alive.', '{time}. Morning progress check.', 'It’s {time}. Let’s get stuff done.',
    '{time}. Snack or ship?', '{time}. Nearly lunch, nearly done?', '{time}. Morning magic.', 'It’s {time}. How about a quick test run?',
    '{time}. Big task or small task?', '{time}. Brain fully booted.', '{time}. Bagel or bug fix?', 'It’s {time}. The morning is on your side.',
    '{time}. Stay hydrated, stay sharp.', '{time}. Push before lunch?', '{time}. Keep calm and commit.', 'It’s {time}. Let’s build something good.',
    '{time}. Morning check-in.', '{time}. Stand up and stretch?', '{time}. Focus mode engaged.', 'It’s {time}. Tackle the big one.',
    '{time}. Muffin or merge?', '{time}. Rolling right along.', '{time}. The best hours are now.', 'It’s {time}. Clear head, clear code.',
    '{time}. A little progress goes a long way.', '{time}. Snack time already?', '{time}. On track for a great day.', 'It’s {time}. Coffee refill?',
    '{time}. Let’s get into the zone.', '{time}. Midmorning momentum.', '{time}. Fruit or focus?', 'It’s {time}. What’s on deck?',
    'Coffee is the best compiler.', 'Ideas are flowing this morning.', 'A great morning for clean code.', 'Let’s get some green checkmarks.',
    'Good mornings make good code.', 'Ready for a productive day?', 'Let’s write something you’re proud of.', 'Fresh morning, fresh features.',
    'The morning shift is on.', 'Your brain is at its best right now.', 'Dive into something challenging.', 'A morning to remember.',
    'Tackle that feature you’ve been eyeing.', 'Morning check: everything compiles?', 'Clear the decks for deep work.', 'Mornings are for making progress.',
    'Busy morning? Let’s focus.', 'Turn on the focus music.', 'Another day, another deploy.', 'The best bugs are fixed before lunch.',
    'Today’s code won’t write itself.', 'Morning momentum is real.', 'Let’s do this, one line at a time.', 'Start the day with a cleanup.',
    'Your projects are ready when you are.', 'Big ideas need morning energy.', 'Morning. Let’s move fast and fix things.', 'Sunlight is good for debugging.',
    'A good morning to start something new.', 'Make the morning productive and the afternoon easy.', 'Let’s chip away at the backlog.',
    'Bright ideas in the bright morning.', 'Fresh eyes catch more bugs.', 'Get in the zone and stay there.', 'This is what mornings are for.',
    'Write the tests first? Bold.', 'Momentum builds momentum.', 'Morning! Let’s keep things simple.', 'One feature closer to done.',
    'The morning is full of promise.', 'Let’s get your head in the code.', 'Productive mornings, peaceful evenings.', 'Plan, build, ship.',
    'The morning crew checks in.', 'A great day to learn something new.', 'Hit your stride this morning.', 'Clean code, clear mornings.',
    'Everything’s ready for you.', 'Let’s get creative this morning.', 'The keyboard is calling.', 'Start where you left off.',
    'Today’s first win is close.', 'Morning hustle, gentle pace.', 'A cup of focus, served hot.', 'Morning is the best debugging hour.',
    'Code with intention today.', 'Up and building.', 'Your morning, your masterpiece.', 'The day is shaping up nicely.', 'Turn coffee into features.',
    'Morning plans: build great stuff.', 'Let the morning carry you.', 'Nothing like a productive morning.', 'Write it, test it, ship it.',
    'Rolling into a busy morning.', 'Sharpen the code this morning.', 'Morning goals: one solid commit.', 'A fresh morning to iterate.',
    'Find the flow and ride it.', 'Code now, celebrate at lunch.', 'Morning vibes, good code.', 'The morning is a great teammate.',
    'Small steps, big progress.', 'Make today’s first commit a good one.', 'Bring your best ideas this morning.',
  ],
  // Noon to 2pm
  [
    '{time}. Snack or break?', 'It’s {time}. Lunch time?', '{time}. Eat first, code later.', '{time}. Sandwich or semicolons?',
    '{time}. Midday check-in.', 'It’s {time}. Hungry for bugs?', '{time}. Lunch at the desk again?', '{time}. Recharge time.', '{time}. Half the day done.',
    'It’s {time}. Food break?', '{time}. Pizza or pull request?', '{time}. Time to refuel.', '{time}. Salad and syntax?',
    'It’s {time}. A quick lunchtime fix?', '{time}. Step away for a bit?', '{time}. Noodles or nodes?', '{time}. The afternoon is coming.',
    'It’s {time}. Grab some lunch first.', '{time}. Soup or source code?', '{time}. Lunch is calling.', '{time}. A quick walk, then code?',
    'It’s {time}. Midday momentum.', '{time}. Burger or build?', '{time}. Eat something, seriously.', '{time}. Lunch and learn?',
    'It’s {time}. Hydration check.', '{time}. Tacos or tests?', '{time}. Back from lunch?', '{time}. Feeding time for coders.',
    'It’s {time}. Leftovers and logic?', '{time}. Break time or crunch time?', '{time}. The sun is high.', '{time}. Rice or refactor?',
    'It’s {time}. Lunchtime commit?', '{time}. Time to stretch your legs.', '{time}. A bite and a build?', '{time}. Midday reset.',
    'It’s {time}. Hope you’ve eaten.', '{time}. Wraps or wrappers?', '{time}. Lunch break debug?', '{time}. Second half starts soon.',
    'It’s {time}. Snack attack?', '{time}. Sushi or scripts?', '{time}. Fuel up, then focus.', '{time}. Quick break, then back at it.',
    'It’s {time}. Time for a breather.', '{time}. Dumplings or deploys?', '{time}. Midday, mid-feature.', '{time}. A good time for a recap.',
    'It’s {time}. Lunch is a feature, not a bug.', '{time}. Pasta or patches?', '{time}. Rest your eyes for a second.', '{time}. Halfway there.',
    'It’s {time}. Eat, then iterate.', '{time}. Coffee after lunch?', '{time}. Fruit break?', '{time}. Let the food settle, let the code compile.',
    'It’s {time}. Lunch o’clock.', '{time}. Chips or checks?', '{time}. Midday merge?', '{time}. Recharged?', 'It’s {time}. Quick look at the backlog?',
    '{time}. Curry or code review?', '{time}. The afternoon shift approaches.', '{time}. Time for a quick walk?', 'It’s {time}. Lunch, then launch.',
    '{time}. Bento or branches?', '{time}. Midday break earned.', '{time}. Eat well, code well.', 'It’s {time}. Peak sunshine, peak focus.',
    'Lunch is the best debugger.', 'Step away, come back sharper.', 'Hungry minds build better code.', 'A full stomach and a full backlog.',
    'Midday is for momentum.', 'Lunchtime clarity incoming.', 'Fresh air before fresh code?', 'Don’t skip lunch, skip the bugs.',
    'Time to refuel your brain.', 'Lunchtime lightning round?', 'A short break makes long progress.', 'Food for thought, then thoughts for code.',
    'Halfway through the day already?', 'Midday sunshine, midday focus.', 'Recharge and conquer.', 'The best ideas come after lunch.',
    'Afternoon’s on the horizon.', 'Eat lunch away from the keyboard. Maybe.', 'Lunch break? Code break? Both?', 'Midday is a great time to review.',
    'A tasty break before the afternoon.', 'Bring lunch, bring ideas.', 'Snack and ship.', 'Don’t forget to look away from the screen.',
    'A sunny midday hello.', 'Lunch is a great time to plan.', 'Time to recharge the batteries.', 'Plenty of afternoon left to build.',
    'Quick lunch, quick fix.', 'Fuel the coder, fuel the code.', 'Midday push, here we go.', 'You’re crushing it today.', 'Lunch hour, power hour.',
    'Every great app needs a lunch break.', 'Keep calm and eat lunch.', 'Bite-sized tasks for lunchtime.', 'Recharge your brain and your laptop.',
    'Midday wins are underrated.', 'Lunch then launch?', 'A little lunch, a little code.', 'The day is half yours already.', 'Time for a sunny stretch.',
    'Pause, eat, resume.', 'Lunchtime is thinking time.', 'Midday brain needs midday fuel.', 'A fresh start for the afternoon.', 'Midday magic incoming.',
    'Lunch: the most important meeting.', 'Grab some sunshine before the afternoon.', 'Lunchtime adventures in code.', 'Your code missed you at lunch.',
    'Hungry? Your bugs are too.', 'Short break, big comeback.', 'Fuel up for a strong finish.', 'Midday mindset: steady.', 'Let’s keep this day rolling.',
    'Lunchtime tinkering?', 'A light lunch for a light refactor.', 'The afternoon awaits.', 'Midday is the turning point.',
    'Bring the morning energy into the afternoon.', 'Eat, stretch, code.', 'Lunch breaks make better builds.', 'Ready for the second half of the day?',
    'Spice up the afternoon with a new feature.', 'Lunch is done, the fun begins.', 'Lunchtime experiments welcome.', 'Your midday dose of productivity.',
    'Take five, then take on the bugs.', 'A tasty midday commit.', 'Noon vibes, good code.', 'The sun’s at the top. So are you.',
    'Midday mission: finish one thing.', 'Snack-sized commits for snack time.', 'A balanced lunch, a balanced codebase.',
  ],
  // 2pm to 5pm
  [
    '{time}. Afternoon coffee?', 'It’s {time}. Time for a snack.', '{time}. Push through the slump?', '{time}. Tea time?',
    '{time}. Wrap it up or keep going?', 'It’s {time}. Second wind time.', '{time}. Cookie or commit?', '{time}. Afternoon focus.', '{time}. Quick stretch?',
    'It’s {time}. How’s the day going?', '{time}. Let’s land that PR.', '{time}. Snack break earned.', '{time}. Still plenty of daylight.',
    'It’s {time}. Coffee or a walk?', '{time}. Afternoon sprint.', '{time}. Feeling sleepy? Let’s fix that.', '{time}. Review time?',
    'It’s {time}. Closing in on the day.', '{time}. Nuts or nodes?', '{time}. Finish strong.', '{time}. A good time for tests.',
    'It’s {time}. Let’s close some tickets.', '{time}. Hydration break?', '{time}. Afternoon check-in.', '{time}. Keep the streak going.',
    'It’s {time}. Golden hour is coming.', '{time}. Chocolate or code?', '{time}. Last push before evening.', '{time}. Time to tidy up.',
    'It’s {time}. Afternoon slump? Not today.', '{time}. Popcorn or pull requests?', '{time}. Steady afternoon.', '{time}. One more feature?',
    'It’s {time}. Wrap-up hours begin.', '{time}. Let’s polish something.', '{time}. Bring on the second wind.', '{time}. Afternoon tea and terminal.',
    'It’s {time}. The day’s home stretch.', '{time}. Fix it before five?', '{time}. Cracker or compile?', '{time}. Time to stand up.',
    'It’s {time}. Still going?', '{time}. Afternoon vibes.', '{time}. A little snack, a little code.', '{time}. The light is getting golden.',
    'It’s {time}. Plenty left in the tank?', '{time}. Merge before the evening?', '{time}. Afternoon pick-me-up?', '{time}. Let’s get some tests green.',
    'It’s {time}. Coffee number three?', '{time}. Apple or app?', '{time}. Almost evening.', '{time}. Last stretch of the workday.',
    'It’s {time}. Deep breath, deep work.', '{time}. Biscuit or build?', '{time}. Wrap up a feature?', '{time}. Afternoon flow state.',
    'It’s {time}. Plenty of time to finish.', '{time}. Granola or Git?', '{time}. Late afternoon, sharp focus.', '{time}. Time for a quick review.',
    'It’s {time}. Keep it rolling.', '{time}. Wrap up or ramp up?', '{time}. A good time to commit.', '{time}. Afternoon munchies?',
    'It’s {time}. Evening’s not far off.', '{time}. Smoothie or syntax?', '{time}. Cleanup time?', '{time}. Afternoon power hour.',
    'It’s {time}. Let’s wrap this one up.',
    'The afternoon is for finishing.', 'Steady wins the afternoon.', 'Beat the slump with a quick win.', 'Afternoon light, focused mind.',
    'Snacks are fuel for afternoon coding.', 'The home stretch is here.', 'Let’s land something today.', 'Tidy code, tidy afternoon.',
    'Get those last tasks done.', 'Afternoon energy, let’s go.', 'Wrap up the loose ends.', 'Polish time.', 'Afternoons are underrated.',
    'Keep calm and code on.', 'Your second wind is here.', 'Ship it before sunset?', 'The afternoon belongs to the persistent.',
    'A slow afternoon? Speed it up.', 'Finish what you started this morning.', 'Afternoon goals: one more green check.',
    'Make it work, then make it pretty.', 'A great afternoon for testing.', 'Clean up the morning’s mess.', 'Cruise control for the afternoon.',
    'The finish line is in sight.', 'Afternoon brain, slow and steady.', 'Write the docs while it’s fresh?', 'Afternoon: the refactor zone.',
    'Time to bring it all together.', 'Wake up, afternoon brain.', 'Let’s turn the afternoon around.', 'Small fixes, big afternoon.',
    'Your afternoon to-do list is beatable.', 'One more push.', 'The sun is lowering. The bar is not.', 'Afternoon, the quiet achiever.',
    'Shake it off and code on.', 'An afternoon of steady progress.', 'Get it done, then get outside.', 'Afternoon commits feel great.',
    'Late afternoon, last few bugs.', 'Keep up the good work.', 'Bring it home this afternoon.', 'Coffee makes afternoons possible.',
    'Code now, relax later.', 'Afternoon focus beats evening rush.', 'Ready for a strong finish?', 'Let’s squash a few more.',
    'Afternoon hustle, gentle pace.', 'Ship something before dinner.', 'The afternoon is full of wins.', 'Keep the momentum from lunch.',
    'Afternoon is great for reviews.', 'Turn the afternoon into a feature.', 'Clear the board before evening.', 'Plenty of daylight for a big idea.',
    'Afternoon quiet, focused work.', 'Bit by bit, it’s coming together.', 'Grind now, glide later.', 'Afternoons were made for tinkering.',
    'You’re almost there.', 'Stay sharp this afternoon.', 'A cup of tea and a clean build.', 'The day isn’t done yet, not by a long shot.',
    'Afternoon goals unlocked.', 'Clean diffs, calm afternoon.', 'Let’s make the most of the light.', 'One task closer to done.',
    'Afternoon success starts now.', 'Finishing touches time.', 'A brisk afternoon of building.', 'Ride the afternoon wave.',
    'Hello, afternoon adventurer.', 'Strong coffee, strong finish.',
  ],
  // 5pm to 8pm
  [
    '{time}. Dinner or debugging?', 'It’s {time}. Evening session?', '{time}. Time to unwind with code?', '{time}. Sunset coding.', '{time}. Dinner first?',
    'It’s {time}. Work’s over, fun begins.', '{time}. Side project hours.', '{time}. Golden hour build.', '{time}. Takeout or tests?',
    'It’s {time}. How was your day?', '{time}. Let’s build something fun.', '{time}. Snack before dinner?', '{time}. Evening flow.',
    'It’s {time}. Free time is code time.', '{time}. Cooking or coding?', '{time}. The evening is yours.', '{time}. Wind down with a commit.',
    'It’s {time}. After-hours magic.', '{time}. Dinner’s on, code’s on.', '{time}. Relax and build.', '{time}. Evening check-in.',
    'It’s {time}. One more feature before dinner?', '{time}. Pizza night and pull requests?', '{time}. Twilight tinkering.',
    '{time}. Watch the sunset or ship one?', 'It’s {time}. Evening plans?', '{time}. Kick back and code.', '{time}. A calm evening build.',
    '{time}. Leftovers or logic?', 'It’s {time}. The day’s winding down.', '{time}. Dinner break?', '{time}. Time for your passion project.',
    '{time}. Evening hustle.', 'It’s {time}. Let’s end the day well.', '{time}. Stew or source?', '{time}. Evening ideas welcome.',
    '{time}. A cozy evening ahead.', 'It’s {time}. Family time or code time?', '{time}. Light dinner, light refactor.', '{time}. Dusk is here.',
    '{time}. Unplug from work, plug into fun.', 'It’s {time}. The commute is over.', '{time}. Grill or Git?', '{time}. Evening experiments?',
    '{time}. Wind-down mode.', 'It’s {time}. Time to create.', '{time}. Dinner’s almost ready?', '{time}. Evening sprint.', '{time}. Sun’s going down.',
    'It’s {time}. A good hour for fun code.', '{time}. Salad or scripts?', '{time}. Let’s tinker.', '{time}. Evening focus.', 'It’s {time}. Your time now.',
    '{time}. Snack, dinner, or deploy?', '{time}. Evening hacking hours.', '{time}. Relaxed and ready.', 'It’s {time}. What are we building tonight?',
    '{time}. Soup and syntax?', '{time}. Evening calm.', '{time}. Start something new?', 'It’s {time}. Off the clock?', '{time}. Tacos tonight?',
    '{time}. Evening wins.', '{time}. Fun project o’clock.', 'It’s {time}. Let’s wrap the day nicely.', '{time}. Wind down or gear up?',
    '{time}. Dinner, then deploy?', '{time}. Evening glow.', 'It’s {time}. Time to play with code.',
    'Evenings are for building what you love.', 'Clock out, code in.', 'The evening is your playground.', 'Side projects love evenings.',
    'Unwind with a little code.', 'Dinner can wait five minutes.', 'Evening is for experiments.', 'The day’s work is done. Now the fun.',
    'Sunset hues, fresh views.', 'Evening glow, steady flow.', 'Make tonight a creative one.', 'Relaxed evening, relaxed code.',
    'Golden light, golden ideas.', 'Low stakes, high fun.', 'Build something just because.', 'Evening is where hobbies become products.',
    'A good evening to learn something new.', 'Treat yourself to some fun code.', 'Evening plans: build, eat, repeat.', 'No deadlines, just ideas.',
    'Your evening, your pace.', 'Turn that idea into code tonight.', 'Twilight and a terminal.', 'The quiet part of the day begins.',
    'Evening is the best brainstorm.', 'Recharge with a fun project.', 'After work, for the joy of it.', 'A peaceful evening build.',
    'Evenings are made for tinkering.', 'Cook dinner, compile code.', 'The evening session awaits.', 'Code something cool tonight.',
    'Golden hour, golden commit.', 'Rest your mind with something fun.', 'Evening creativity unlocked.', 'A little evening magic.',
    'Code at your own pace tonight.', 'Shake off the day with a fun build.', 'Here’s to a productive evening.', 'Wind down the right way.',
    'Build for fun tonight.', 'Evening light, light work.', 'Easy evening, easy wins.', 'Dinnertime ideas welcome.', 'Your side quest is ready.',
    'Evening edition of your codebase.', 'Let the evening inspire you.', 'Ideas over dinner, code after.', 'Your evening project is calling.',
    'Nothing to prove, just things to build.', 'Unwind, then unwrap a new feature.', 'Sunset vibes, smooth builds.', 'Evening is when the fun starts.',
    'Let’s play with some code.', 'Evening flow is the best flow.', 'A quiet evening with good code.', 'Tonight is for curiosity.',
    'Build the thing you’ve been dreaming of.', 'A cozy coding evening.', 'Evening shift, by choice.', 'Do something fun with the evening.',
    'Time for the passion project.', 'Late day, great day.', 'Evening clarity, fresh ideas.', 'Day’s done, let’s have fun.',
    'Pour a drink and open a project.', 'A sunset to code by.', 'Ease into the evening.', 'Evening wins count too.', 'Code to unwind.',
    'The best way to end the day.', 'Sunset, snacks and source code.', 'Pick something fun to work on.', 'Make the evening yours.',
    'Evening is calling, and so is your editor.',
  ],
  // 8pm to midnight
  [
    '{time}. Late snack?', 'It’s {time}. Night session?', '{time}. Bedtime or bug time?', '{time}. Cozy coding hour.', '{time}. One more commit?',
    'It’s {time}. Still feeling creative?', '{time}. Tea and terminal.', '{time}. Night owl warming up.', '{time}. Late-night build?',
    'It’s {time}. The house is quiet.', '{time}. Popcorn and pull requests?', '{time}. Sleepy yet?', '{time}. Let’s finish strong.',
    'It’s {time}. Time for some focus.', '{time}. Ice cream or iterations?', '{time}. Night mode.', '{time}. Wrap up or keep going?',
    'It’s {time}. How about one last fix?', '{time}. Starry night coding.', '{time}. Late dinner, late commit?', '{time}. Wind down slowly.',
    'It’s {time}. Not tired yet?', '{time}. Midnight is coming.', '{time}. Blanket and backlog.', '{time}. Night thoughts in code.',
    'It’s {time}. Cozy session ahead.', '{time}. Cookies or code?', '{time}. Bedtime is negotiable.', '{time}. A quiet night build.',
    'It’s {time}. Let’s get one thing done.', '{time}. Hot cocoa and hotfixes?', '{time}. The night’s just starting.', '{time}. Pajama coding time.',
    'It’s {time}. Night owl or early sleeper?', '{time}. Late bloomer session.', '{time}. Wrap up the day.', '{time}. Dim lights, bright code.',
    'It’s {time}. A late-night idea?', '{time}. Snack or sleep?', '{time}. Moon’s up.', '{time}. A night of building.',
    'It’s {time}. Ready for some quiet code?', '{time}. Chamomile and commits?', '{time}. Nighttime tinkering.', '{time}. Nearly bedtime.',
    'It’s {time}. A few good hours left?', '{time}. Dark theme weather.', '{time}. Late but lively.', '{time}. Night calm.', 'It’s {time}. One more test?',
    '{time}. Midnight is calling, answer later.', '{time}. Evening became night.', '{time}. Code under the stars.', 'It’s {time}. Unwind with a fix.',
    '{time}. Late-night snack attack?', '{time}. Final push of the day.', '{time}. Night shift on.', 'It’s {time}. Silence is golden.',
    '{time}. Wind down or dive in?', '{time}. Bedtime story: a clean build.', '{time}. Nightcap commit?', 'It’s {time}. Ideas still flowing?',
    '{time}. Late-night coding vibes.', '{time}. The day’s last chapter.', '{time}. Rest soon?', 'It’s {time}. Quiet hours begin.',
    '{time}. Snuggle up and code.', '{time}. Last commit of the day?', '{time}. Night, builder.', 'It’s {time}. Sleep can wait a bit.',
    'Night is where the side projects thrive.', 'The quiet hours are here.', 'Nights are for deep thinking.', 'Code with the stars.',
    'Late, but full of ideas.', 'Get cozy with your code.', 'The night is your canvas.', 'A calm night for a careful refactor.', 'Night owls unite.',
    'The best focus happens after dark.', 'Your nightly build awaits.', 'Bedtime is just a suggestion.', 'Ideas grow in the dark.',
    'Quiet nights, clean code.', 'The night has no deadlines.', 'One more line, then lights out.', 'Night breeze, easy code.',
    'Code by candlelight. Or monitor light.', 'Peaceful night, productive mind.', 'Late-night fixes are the most satisfying.',
    'Rest is near. So is done.', 'A quiet room and a loud idea.', 'Slow down and build something nice.', 'The night belongs to the curious.',
    'Moonlight makes good code.', 'Let the night inspire you.', 'Late hours, light bugs.', 'Write it tonight, polish it tomorrow.',
    'Night calm, steady hands.', 'Time to code in peace.', 'The perfect night for a fresh branch.', 'Dark skies, bright ideas.',
    'Night time is thinking time.', 'Code a bit before you sleep.', 'A soft night for gentle refactors.', 'Night owls make great builders.',
    'Close the day with something you love.', 'The evening glow fades, the screen glows on.', 'Nighttime clarity.', 'Bugs hide at night. Go find them.',
    'A night well coded.', 'Late-night momentum.', 'Stars out, code out.', 'The quiet before sleep.', 'Night is the best time to experiment.',
    'Bedtime coding is a sacred ritual.', 'A blanket, a laptop and big plans.', 'The day’s done, the night’s fun.',
    'Unwind with the hum of the keyboard.', 'Sleepy town, busy screen.', 'Night is where great ideas get built.', 'Code a dream before you dream.',
    'Late nights, bright ideas.', 'The night shift has its perks.', 'Silent night, smooth code.', 'Small commits before sleep.', 'End the day with a fix.',
    'Make tonight count.', 'Nighttime is the right time.', 'A cozy night of creativity.', 'Your brain is still buzzing.',
    'Code softly, the night is listening.', 'Nights like these build great things.', 'A quiet push before bed.', 'Stars, snacks and syntax.',
    'Rest your eyes after this one.', 'Nightly reflections, nightly commits.', 'The dark is no match for your screen.', 'Gentle code for a gentle night.',
    'The night owl’s hour.', 'Late-night craftsmanship.', 'Into the night we build.', 'Even the bugs are getting sleepy.', 'Tonight’s goal: one solid fix.',
    'Finish the day on a high note.',
  ],
];
// Mixed in on their days (0 is Sunday).
const GREET_DAYS: Record<number, string[]> = {
  0: ['Sunday side project?', 'Lazy Sunday, busy editor.', 'Sunday coding is the best kind.', 'A slow Sunday for a fun build.', 'Sunday funday, coding edition.', 'Weekend’s last stretch. Make it fun.'],
  1: ['Monday again? Let’s make it a good one.', 'New week, new commits.', 'Fresh week, fresh backlog.', 'Monday momentum starts here.', 'Let’s start the week strong.', 'Mondays are better with a green build.'],
  2: ['Tuesday: the week’s real start.', 'Tuesday’s a great day to ship.', 'Keep the week rolling.', 'Tuesday focus, full speed.', 'Tackle-it Tuesday.', 'Two days in and going strong.'],
  3: ['Halfway through the week!', 'Wednesday: over the hump.', 'Midweek momentum.', 'Hump day hacking?', 'The week’s halfway done. Let’s keep going.', 'Wednesday wins incoming.'],
  4: ['Almost Friday. Keep going.', 'Thursday push before the weekend.', 'Thursday: the unsung hero of the week.', 'One more day till Friday.', 'Thursday thoughts, Thursday commits.', 'Close out the week strong.'],
  5: ['Friday! Ship it before the weekend?', 'Friday deploy? Brave.', 'It’s Friday. Let’s wrap things up.', 'Weekend’s almost here.', 'Friday feeling, coding flow.', 'End the week with a win.'],
  6: ['Saturday side quest?', 'Weekend coding session?', 'Saturday: no meetings, just code.', 'A weekend for building cool stuff.', 'Saturday tinkering time.', 'Weekend mode: creative.'],
};
// Month-day keys ("10-31"; "05-19" with leading zeros works too) for a few special dates. On one of these days Home
// greets with its lines only.
const GREET_DATES: Record<string, string[]> = {
  '1-1': ['Happy New Year! First commit of the year?', 'New year, new projects.', 'Fresh year, fresh repo.'],
  '2-14': ['Show your code some love today.', 'Roses are red, builds are green.'],
  '3-14': ['Happy Pi Day! 3.141592653 reasons to code.'],
  '4-1': ['No jokes, just code. Probably.'],
  '5-4': ['May the fork be with you.'],
  '10-31': ['Happy Halloween! Hunting some spooky bugs?', 'Trick or treat? Treat yourself to a clean build.', 'Spooky season, scary stack traces.'],
  '12-24': ['Christmas Eve coding? Santa’s checking your commits twice.'],
  '12-25': ['Merry Christmas! A gift for your project?'],
  '12-31': ['Last commit of the year?', 'Closing out the year with code.'],
  '10-15': ['Fun fact: Did you know BreezeCode was built on this day?','Fun Fact: Did you know BreezeCode Foundation was built during a Hackathon!'],
  '05-19': ['Happy Birthday to @itsphatto'],
  '01-15': ['Happy Birthday to @Sapfire151'],
  '11-13':['Happy Birthday to @LangZab','Happy Birthday to Porsche!'],
  
};

// A date's month-day key: "5-19", or "05-19" padded.
const dayKey = (d: Date, padded = false) => padded
  ? `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  : `${d.getMonth() + 1}-${d.getDate()}`;

// Once picked a line stays for that slot, so Home re-rendering doesn't swap it under you.
// shown is the line as last filled in, so the ticker below can tell it's still on screen.
let greetPick: { key: string; line: string; shown: string } | null = null;
function timeGreeting(now = new Date()): string {
  const h = now.getHours();
  const slot = GREET_SLOTS.findIndex(s => h < s.until);
  const key = `${now.toDateString()}:${slot}`;
  if (greetPick?.key !== key) {
    // A special date (a holiday, a birthday) always gets its own line rather than one lost among the everyday ones.
    const special = GREET_DATES[dayKey(now)] ?? GREET_DATES[dayKey(now, true)];
    const pool = special ?? [
      ...GREET_SLOTS[slot].lines,
      ...GREET_MORE[slot],
      ...GREET_DAYS[now.getDay()],
    ];
    greetPick = { key, line: pool[Math.floor(Math.random() * pool.length)], shown: '' };
  }
  greetPick.shown = greetPick.line
    .replace('{time}', now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }))
    .replace('{day}', now.toLocaleDateString([], { weekday: 'long' }));
  return greetPick.shown;
}
// Keeps the clock in a line current (and moves to the next slot's line) while Home shows it. It rests while the
// window is unseen, and under the power saver looks twice a minute (power.ts).
const tickGreeting = () => {
  const lead = $('#homeLead');
  if (greetPick && lead.textContent === greetPick.shown) lead.textContent = timeGreeting();
};
decorInterval(tickGreeting, 10_000, 30_000);
onDecorChange(() => { if (!decorUnseen()) tickGreeting(); }); // back in view: the time shown may be minutes old

/* ----- Home's greeting types itself in at launch (init.ts) ----- */
// The title's letters rise into their line one after another, then the line under it follows word by word. It is
// held at the first frame until the returned play() runs (the window may still be see-through), and ends as plain text.
function holdGreeting(): () => void {
  const title = $('#homeTitle'), lead = $('#homeLead');
  if (!title.getClientRects().length || motionOff() || reducedMotion()) return () => {};
  const anims: Animation[] = [], restores: (() => void)[] = [];
  const type = (el: HTMLElement, letters: boolean, start: number, step: number, duration: number, from: Keyframe) => {
    const text = el.textContent ?? '';
    const units: HTMLElement[] = [];
    el.textContent = '';
    for (const part of text.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s/.test(part)) { el.append(part); continue; }
      const word = el.appendChild(document.createElement('span'));
      word.className = 'gt-w';
      for (const unit of letters ? [...part] : [part]) {
        const span = word.appendChild(document.createElement('span'));
        span.className = 'gt';
        span.textContent = unit;
        units.push(span);
      }
    }
    units.forEach((u, i) => anims.push(u.animate([from, { opacity: 1, transform: 'none', filter: 'blur(0)' }],
      { duration, delay: start + i * step, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' })));
    // Text filled in again meanwhile (a sign-in, the clock) has already replaced the spans: leave it.
    restores.push(() => { if (units[0] && el.contains(units[0])) el.textContent = text; });
    return start + units.length * step;
  };
  const rise: Keyframe = { opacity: 0, transform: 'translateY(1.1em)', filter: 'blur(3px)' };
  let at = 80;
  for (const part of [$('#homeGreet'), $('#homeName')]) at = type(part, true, at, 38, 620, rise);
  type(lead, false, at + 120, 55, 520, { opacity: 0, transform: 'translateY(.45em)', filter: 'blur(6px)' });
  anims.forEach(a => a.pause());
  return () => {
    anims.forEach(a => a.play());
    void Promise.allSettled(anims.map(a => a.finished)).then(() => restores.forEach(r => r()));
  };
}

/* ----- A new board chat’s greeting (board.ts boxHelloHtml): one of these, a new one every 10 seconds ----- */
const BOARD_GREETINGS = `
Let’s build something great.
What are we making today?
Ready when you are.
Start with one line.
Small steps, big builds.
What’s on your mind?
Let’s turn that idea into code.
A blank page, endless options.
Pick a problem. Let’s solve it.
Let’s make it work, then make it nice.
Describe it. We’ll build it.
What should we fix first?
Let’s squash some bugs.
One prompt away from progress.
Dream it, type it, ship it.
Ask me anything about your code.
Let’s refactor something messy.
Clean code is a love letter.
Let’s build the thing.
Bring me your hardest problem.
Let’s make today productive.
Tell me what you need.
Let’s write the first draft.
Let’s make it simpler.
Let’s make it beautiful.
Let’s untangle that logic.
Something to prototype?
Let’s sketch it in code.
Let’s chase down that error.
Where should we begin?
Let’s explore your codebase.
Need a second pair of eyes?
Let’s pair on it.
New chat, fresh start.
A clean slate for clean code.
Let’s document that function.
Let’s add that missing feature.
Let’s polish the rough edges.
Let’s break it down step by step.
Let’s make it production ready.
Let’s find the root cause.
Let’s read the stack trace together.
Let’s design the API first.
Let’s think it through.
Let’s get unstuck.
Let’s wire it all up.
Let’s connect the dots.
Let’s build it right.
Let’s make it delightful.
Let’s make users smile.
Let’s write a script for that.
Let’s optimize the hot path.
Let’s profile it first.
Let’s rename things properly.
Let’s split that giant file.
Let’s set up the project.
Let’s scaffold something new.
Let’s try a bold idea.
Let’s learn something new.
Let’s level up the codebase.
Let’s close some issues.
Let’s review that diff.
Let’s handle the edge cases.
Let’s add some logging.
Let’s make it accessible.
Let’s add dark mode.
Let’s ship a tiny win.
Let’s make progress, not perfection.
Think, then type.
Build with care.
Debug with patience.
Refactor with courage.
Test with curiosity.
Commit with clarity.
Deploy with a smile.
Today’s a good day to refactor.
Today’s a good day to learn.
Today’s a good day to fix things.
Your code, your rules.
Your idea, our build.
The cursor is blinking. So is opportunity.
A blinking cursor means possibilities.
Every bug has an answer.
Every project starts with hello.
Every expert was once a beginner.
Every fix makes it better.
Every commit tells a story.
Nothing compiles itself. Let’s help.
Let’s write something elegant.
Let’s write something clever.
Let’s write something fun.
Let’s write something new.
Make it work. Make it right. Make it fast.
Simple beats clever.
Readable beats short.
Shipped beats stuck.
Tested beats hoped.
Measured beats guessed.
Focus mode: on.
Builder mode: on.
Ship mode: on.
Curiosity mode: on.
Let’s go.
Let’s do this.
Let’s get building.
Let’s get shipping.
Let’s get going.
Hello, builder.
Hello, maker.
Hello, hacker.
Welcome back, builder.
Good to see you.
Nice to see you again.
Back at it?
Missed you. Let’s code.
What’s the plan?
What’s the mission?
What’s the goal today?
What’s next on the list?
What’s the big idea?
What would make this better?
What would you build with no limits?
What if we tried it differently?
How can I help?
How should we approach this?
Shall we begin?
Shall we refactor?
Shall we write some tests?
Shall we dig in?
Want to build something?
Want to learn something?
Want to try something new?
Need a hand?
Need a fresh perspective?
Need a quick fix?
I’m your rubber duck today.
I’m all ears.
I’m ready to build.
Talk to me about your code.
Tell me about your project.
Tell me what you’re building.
Show me the error.
Show me the code.
Paste it in. Let’s look.
Let’s look under the hood.
Let’s peek at the logs.
Let’s trace the data.
Let’s follow the request.
Let’s inspect the state.
Let’s mock that service.
Let’s cache that result.
Let’s memoize it.
Let’s debounce it.
Let’s paginate it.
Let’s index that query.
Let’s migrate the database.
Let’s seed some data.
Let’s validate that input.
Let’s secure that endpoint.
Let’s rotate those keys.
Let’s add rate limiting.
Let’s handle the timeout.
Let’s retry gracefully.
Let’s fail safely.
Let’s recover cleanly.
Let’s type it properly.
Let’s tighten the types.
Let’s remove the any.
Let’s make it composable.
Let’s make it reusable.
Let’s inline that helper.
Let’s flatten that nesting.
Let’s simplify that condition.
Let’s name that constant.
Let’s kill that TODO.
Let’s clean up the imports.
Let’s update the dependencies.
Let’s pin those versions.
Let’s lazy-load it.
Let’s tree-shake it.
Let’s speed up startup.
Let’s cut the render time.
Let’s smooth that animation.
Let’s fix the layout shift.
Let’s center that div.
Let’s pick a better font.
Let’s fix the spacing.
Let’s refine the colors.
Let’s add a loading state.
Let’s add an empty state.
Let’s add keyboard shortcuts.
Let’s add a search bar.
Let’s add a settings page.
Let’s add notifications.
Let’s add an undo button.
Let’s add a dashboard.
Let’s add some charts.
Let’s add an export button.
Let’s add file uploads.
Let’s add real-time updates.
Let’s add a command palette.
Let’s add tooltips.
Let’s add sound effects.
Let’s add a dark theme.
Let’s add a light theme.
Let’s add analytics.
Let’s add a CLI.
Let’s add webhooks.
Let’s add a plugin system.
Let’s add a config file.
Let’s add a changelog.
Let’s add CI.
Let’s add a health check.
Let’s add metrics.
Let’s add tracing.
Let’s add a migration.
Let’s add a unit test.
Let’s add an end-to-end test.
Let’s add a snapshot test.
Let’s add a benchmark.
Let’s raise the coverage.
Let’s fix the flaky test.
Let’s fix the build.
Let’s fix the merge conflict.
Let’s rebase cleanly.
Let’s open a pull request.
Let’s cut a release.
Let’s write release notes.
Let’s roll back safely.
Let’s ship a hotfix.
Let’s groom the tickets.
Let’s estimate the work.
Let’s draw the architecture.
Let’s pick the right tool.
Let’s choose a framework.
Let’s weigh the tradeoffs.
Let’s prototype both.
Let’s timebox it.
Let’s keep it lean.
Let’s keep it boring.
Let’s keep it fast.
Let’s keep it clean.
Let’s keep shipping.
Keep calm and commit.
Keep calm and debug.
Keep calm and ship it.
Keep calm and write tests.
Stay curious.
Stay focused.
Stay in flow.
Code boldly.
Code calmly.
Code kindly.
Code happily.
Build something you’re proud of.
Build something small today.
Build something weird.
Build the tool you wish existed.
Build it once, build it well.
Ship something small.
Ship something today.
Ship it and learn.
Fix one thing today.
Fix the thing that annoys you.
Fix it before it grows.
Learn one new thing today.
Learn by building.
Break things, then fix them.
Break it down.
Break the problem into pieces.
One bug at a time.
One feature at a time.
One test at a time.
One commit at a time.
Step by step, line by line.
Little by little, it ships.
Brick by brick, build the app.
Let’s raise the walls.
Let’s add the roof.
Let’s paint the walls.
Ideas in, code out.
Coffee in, code out.
Questions in, answers out.
Bugs in, fixes out.
Thoughts in, commits out.
From draft to done.
From bug to fix.
From messy to clean.
From slow to fast.
From broken to working.
From prototype to product.
From hello world to hello users.
Hello, world. Again.
No bugs were harmed today. Yet.
Bugs fear us.
Bug hunting season is open.
Let’s go bug hunting.
Let’s corner that bug.
That bug won’t fix itself.
That bug has met its match.
Have you tried turning it off and on?
It’s not a bug, it’s a feature. Let’s check.
Off-by-one? Let’s count again.
Semicolons optional, curiosity required.
Tabs or spaces? Let’s just build.
There are only two hard problems. Let’s solve one.
The best code is no code. The second best is ours.
No yaks were shaved today.
Rubber duck reporting for duty.
Your friendly neighborhood coder.
Ones and zeros, at your service.
Bits and bytes, let’s make it right.
Functions and fun, let’s begin.
Arrays of ideas, let’s iterate.
Objects of desire, let’s build them.
Promises kept, features shipped.
Async dreams, sync results.
Let’s resolve that promise.
Let’s handle the rejection gracefully.
Let’s await something great.
Let’s filter out the noise.
Let’s reduce the complexity.
Let’s find the needle.
Let’s join the pieces.
Let’s merge the ideas.
Let’s branch out.
Let’s check out something new.
Let’s cherry-pick the best ideas.
Let’s squash the noise.
Let’s push forward.
Let’s compile some ideas.
Let’s interpret the error.
Let’s render something lovely.
Let’s hydrate the page.
Let’s mount the component.
Let’s pass the props.
Let’s hook it up.
Let’s query the data.
Let’s mutate carefully.
Let’s subscribe to progress.
Let’s listen for changes.
Let’s observe the system.
Let’s buffer the chaos.
Let’s pipe it through.
Let’s queue the work.
Let’s spawn a worker.
Let’s scale it up.
Let’s containerize it.
Let’s orchestrate it.
Let’s deploy to the edge.
Let’s go full stack.
Let’s go back to basics.
Let’s zoom out.
Let’s zoom in.
Let’s take a fresh look.
Let’s question the assumption.
Let’s read the docs.
Let’s check the changelog.
Let’s search the issues.
Let’s ask the code.
Let’s bisect the bug.
Let’s reproduce it first.
Let’s make the failing test pass.
Let’s clean up after green.
Red, green, refactor.
Think, code, test.
Read, write, run.
Build, measure, learn.
Try, fail, learn, ship.
Dream, design, deliver.
Write it, test it, ship it.
Clean code, clear mind.
Small diffs, happy reviewers.
Good names, happy future you.
Good tests, calm nights.
Good docs, fewer questions.
Good defaults, happy users.
Your future self is watching.
Write code your future self will love.
Leave the code better than you found it.
Make it boring. Boring is reliable.
Make it small.
Make it kind.
Make it yours.
Make it sing.
Make it snappy.
Make it real.
Make something today.
Make something new.
Make something weird.
Make something fun.
Make the hard thing easy.
Make the slow thing quick.
Make the confusing thing clear.
Make the ugly thing pretty.
Turn coffee into code.
Turn ideas into features.
Turn chaos into structure.
Turn questions into answers.
Turn sketches into software.
Turn red into green.
Turn plans into progress.
A fresh chat for a fresh idea.
A new box, a new beginning.
A good place to start.
A perfect time to code.
A great day for a refactor.
A great day for a bug fix.
A great day to learn.
A tiny fix, a big relief.
A clean diff is a happy diff.
A green build is a good build.
A clear name is a gift.
A good question is half the answer.
An empty box is full of potential.
An open mind, an open editor.
Nothing but possibilities.
Nothing a good test can’t catch.
Nothing we can’t debug.
Anything is possible with enough commits.
Anything you can describe, we can build.
Anything on your mind?
Anything new today?
Something to build?
Something to learn?
Something to ship?
Something to try?
Something cool in mind?
Something big brewing?
Got a bug? I’ve got time.
Got a feature? Let’s build it.
Got a question? Ask away.
Got a minute? Let’s ship.
Got an error? Let’s read it.
Got a dream? Let’s prototype.
Ask away.
Fire away.
Code away.
Lead the way.
Point me at the bug.
Point me at the file.
Point me at the feature.
Let me take the boring part.
Let me write the boilerplate.
Let me explain that code.
Let me find that bug.
Let me tidy that up.
Let me sketch the plan.
Let me check that for you.
Let me help you ship.
Together, we ship.
Together, we debug.
Two heads, one codebase.
You lead, I’ll code.
You decide, I’ll do.
You ask, I answer.
You describe, I build.
Your vision, my keystrokes.
Your idea deserves to exist.
Your codebase, upgraded.
Your bugs, squashed.
Your tests, passing.
Your feature, shipped.
Your app, faster.
Your day, easier.
Your time is valuable. Let’s use it well.
Your ideas matter.
Your next fix is one message away.
Your next breakthrough is one message away.
Ready to build?
Ready to debug?
Ready to refactor?
Ready to create?
Ready to explore?
Ready to deploy?
Ready, set, code.
Ready, steady, ship.
Lights, camera, compile.
Three, two, one, build.
Liftoff in one prompt.
Engines on. Let’s fly.
All systems go.
Houston, we have an idea.
Ground control to builder.
Prepare for takeoff.
The runway is clear.
The road is open.
The floor is yours.
The keyboard is yours.
The editor awaits.
The terminal awaits.
The compiler awaits.
The users await.
The future awaits.
Treasure hidden in the logs.
Here be dragons. Let’s tame them.
Into the codebase we go.
Down the rabbit hole, carefully.
Deep dive time.
Building time.
Shipping time.
Refactoring time.
Learning time.
Creative time.
Maker time.
Hacker time.
Code o’clock.
It’s a good time to start.
It’s never too late to refactor.
It’s okay to start messy.
It’s okay to ask.
It’s okay to delete code.
It’s just code. We’ve got this.
We’ve got this.
We can build that.
We can ship that.
We can figure it out.
We can make it work.
We’ll get there.
We’ll ship it.
We’ll make it shine.
Let’s figure it out together.
Let’s make sense of the mess.
Let’s turn the mess into magic.
Let’s make some magic.
Let’s cook something up.
Let’s cook up a feature.
Let’s bake in some tests.
Let’s stir up some ideas.
Let’s plate the release.
Fresh out of the compiler.
Hot off the press: your next feature.
Handcrafted with care.
Artisanal commits.
Made with love and logic.
Built with curiosity.
Powered by ideas.
Fueled by curiosity.
Driven by users.
Shaped by feedback.
Inspired by problems.
Born from a bug report.
Assembled with care.
Engineered for joy.
Optimized for happiness.
Tuned for speed.
Ready for production.
Ready for anything.
Bring it on.
Let’s tackle it.
Let’s crack it.
Let’s nail it.
Let’s own it.
Let’s solve it.
Let’s fix it.
Let’s test it.
Let’s build on it.
Let’s rethink it.
Let’s rewrite it, carefully.
Let’s see what breaks.
Let’s see what’s possible.
Let’s see where this goes.
Let’s surprise ourselves.
Let’s raise the bar.
Let’s go the extra mile.
Let’s sweat the details.
Let’s get the details right.
Let’s get it right the first time.
Let’s get it working first.
Let’s get it in front of users.
Let’s get feedback early.
Let’s iterate quickly.
Let’s move carefully and ship things.
Let’s be bold.
Let’s be clever.
Let’s be thorough.
Let’s be pragmatic.
Let’s be creative.
Let’s be curious.
Let’s enjoy the process.
Let’s celebrate small wins.
Let’s make it count.
Let’s make a dent.
Let’s make waves.
Let’s make it quietly excellent.
Let’s build in public.
Let’s build for fun.
Let’s build for the future.
Let’s build for scale.
Let’s build for clarity.
Let’s build a better tomorrow, one commit at a time.
Let’s build a game.
Let’s build a website.
Let’s build an app.
Let’s build a library.
Let’s build a plugin.
Let’s build an extension.
Let’s build a landing page.
Let’s build a portfolio.
Let’s build a store.
Let’s build a chat app.
Let’s build a calculator.
Let’s build a timer.
Let’s build a weather app.
Let’s build a quiz.
Let’s build a puzzle.
Let’s build a parser.
Let’s build a compiler.
Let’s build an interpreter.
Let’s build a database.
Let’s build a game engine.
Let’s build a component library.
Let’s build a form.
Let’s build a table.
Let’s build a navbar.
Let’s build a sidebar.
Let’s build a calendar.
Let’s build a kanban board.
Let’s build a markdown editor.
Let’s build a habit tracker.
Let’s build a budget app.
Let’s build a flashcard app.
Let’s build a pomodoro timer.
Let’s build a URL shortener.
Let’s build a file uploader.
Let’s build a search engine.
Let’s build an AI agent.
Let’s build a Discord bot.
Let’s build a CLI tool.
Let’s build a mobile app.
Let’s build a desktop app.
Let’s build a GraphQL API.
Let’s build a real-time app.
Let’s build a multiplayer game.
Let’s build a snake game.
Let’s build a particle system.
Let’s build a visualizer.
Let’s build a synth.
Let’s build a chatbot.
Let’s build a status page.
Let’s build an admin panel.
Let’s build a checkout flow.
Let’s build a settings screen.
Let’s build a profile page.
Let’s build a notification center.
Let’s build a file explorer.
Let’s build a text editor.
Let’s build a color picker.
Let’s build a date picker.
Let’s build a toast system.
Let’s build an infinite scroll.
Let’s build an image gallery.
Let’s build a video player.
Let’s build a map view.
Let’s build a tree view.
Let’s build a diff viewer.
Let’s build a test runner.
Let’s build a build tool.
Let’s build a linter rule.
Let’s build a migration script.
Let’s build a backup script.
Let’s build a webhook handler.
Let’s build an auth system.
Let’s build a permission system.
Let’s build a job queue.
Let’s build a rate limiter.
Let’s build an event bus.
Let’s build an undo stack.
Let’s build a plugin API.
Let’s build a keyboard shortcut system.
Let’s build a command palette.
Let’s build a sync engine.
Let’s build an offline mode.
Let’s build an export feature.
Let’s build a comment system.
Let’s build a like button.
Let’s build a timeline.
Let’s build a progress bar.
Let’s build a loading spinner.
Let’s build a 404 page.
Let’s build an about page.
Let’s build a contact form.
Let’s build a newsletter signup.
Let’s build a waitlist.
Let’s build a proof of concept.
Let’s build a demo.
Let’s build your dream project.
Let’s build something nobody asked for.
Let’s build something everyone needs.
Let’s build something your friends will love.
Let’s build something to show off.
Let’s build something tiny and perfect.
Let’s build something big, one piece at a time.
Let’s build something that sparks joy.
Let’s build something that solves a real problem.
Let’s build something that just works.
Let’s build something unexpected.
Let’s build something open source.
Let’s build something together.
Big apps start with one file.
Big wins start with small fixes.
Great code is read more than written.
Great products are shipped, not imagined.
Great teams ship small and often.
Simplicity is the ultimate sophistication.
Clarity over cleverness.
Users over ego.
Tests over hope.
Data over opinions.
Curiosity over certainty.
Kindness in code reviews.
Courage in refactoring.
Discipline in testing.
Joy in building.
Code is a craft.
Code is a conversation.
Code is a story.
Code is a playground.
Code is a superpower.
Software eats the world. Let’s cook.
Programs must be written for people to read.
Measure twice, deploy once.
Read twice, refactor once.
Test twice, ship once.
Commit early, commit often.
Push small, push often.
Debug calmly, fix permanently.
Document clearly, onboard quickly.
Name well, read easily.
Cache wisely, invalidate carefully.
Abstract carefully, inline freely.
Fearless refactoring starts with tests.
Confidence comes from coverage.
Speed comes from simplicity.
Clarity comes from naming.
Stability comes from tests.
Mastery comes from practice.
Practice makes progress.
Practice makes shipped.
Every error is a clue.
Every warning is a hint.
Every review is a gift.
Every refactor is a fresh start.
Every test is a promise.
Every user is a reason.
Every keystroke is progress.
Keep learning.
Keep shipping.
Keep exploring.
Keep going, you’re doing great.
You’re doing great.
You’re closer than you think.
You’re one fix away.
You’re one test away.
You’re on a roll.
You’re in the zone.
You’re a builder.
You’re a problem solver.
You’re the architect.
You write the story. I’ll write the code.
Captain, the code is ready.
Reporting for duty.
At your service.
Standing by.
Ready for orders.
Mission control, ready.
Assistant online.
Copilot engaged.
Brain warmed up.
Gears turning.
Compiler warmed up.
Fingers stretched.
Coffee poured.
Tea steeped.
Playlist on.
Headphones on, world off.
Notifications off. Let’s code.
Deep work starts now.
Flow state loading.
Creativity loading.
Ideas loading.
Awesomeness loading.
Loading greatness...
Compiling brilliance...
Deploying joy...
Running happiness.exe
Bootstrapping your next idea.
Spinning up something new.
Warming up the engines.
Sharpening the tools.
Polishing the keyboard.
Setting the stage.
Opening the workshop.
The workshop is open.
The lab is ready.
The studio is yours.
Welcome to the lab.
Welcome to your build space.
Welcome to the code side.
Welcome in. Let’s build.
Make yourself at home.
Grab a coffee. Let’s code.
Grab a snack. Let’s debug.
Settle in. Let’s build.
Take a breath. Let’s begin.
Clear your mind. Open your editor.
No rush. Let’s do it right.
No pressure. Just progress.
No idea too small.
No question too basic.
No feature too wild.
No worries, let’s fix it.
Zero bugs is a journey.
Version one starts now.
Version two will be even better.
The next version starts here.
Let’s make version one.
Let’s improve version one.
Chapter one: the first commit.
Page one of your next project.
Episode one: the bug hunt.
Step one: say what you need.
First, a plan.
First, a question.
First, a prototype.
First things first.
Start anywhere.
Start simple.
Start with why.
Start with the user.
Start with the data.
Start with a sketch.
Start with a sentence.
Begin where you are.
Begin with a bug.
Begin with a dream.
Just start.
Just ship it.
Just ask.
Just build.
Just one more feature.
Just one more test.
Just one more commit.
Just a quick change?
Just a small tweak?
Just exploring?
Just here to learn?
Just here to build?
Quick fix? Let’s do it.
Quick prototype? Let’s go.
Quick refactor? Let’s tidy.
Quick win incoming.
Big refactor? Let’s plan it.
Big bug? Let’s corner it.
Big idea? Let’s scope it.
Big day? Let’s start small.
Hard problem? Even better.
Tough bug? Bring it.
Strange behavior? Let’s trace it.
Slow page? Let’s profile.
Messy code? Let’s clean.
New stack? Let’s learn it.
New repo? Let’s set it up.
New idea? Let’s test it.
New day, new code.
New chat, new possibilities.
New bug, new lesson.
New commit, new progress.
Fresh eyes, fresh code.
Fresh start, fresh ideas.
Fresh coffee, fresh commits.
Clean branch, clean mind.
Clean tree, clean slate.
Clean code, happy team.
Happy coding.
Happy building.
Happy debugging.
Happy hacking.
Happy testing.
Happy creating.
Enjoy the build.
Enjoy the flow.
Enjoy the craft.
Have fun shipping.
Have fun breaking things.
Have a great build.
May your tests pass.
May your bugs be shallow.
May your deploys be boring.
May your code compile first try.
May your logs be helpful.
May your focus be deep.
May your diffs be small.
Clear skies, clean code.
Smooth sailing ahead.
Fair winds and passing tests.
Looking good. Let’s build.
Looks like a great day to code.
Feels like a refactor day.
Feels like a bug-fixing day.
Feels like a feature day.
Feels like a building day.
Smells like fresh code.
Sounds like fun. Let’s build.
That sounds doable.
That sounds fun.
Consider it built.
Consider it fixed.
Consider it tested.
Say the word.
Say what you need.
Say it, and we’ll build it.
Speak your mind.
Type your bug.
Type your dream.
Type it out.
Spell it out. I’ll code it up.
Describe the feature.
Describe the dream.
Describe the problem.
Explain it like I’m a compiler.
Talk code to me.
Let’s talk shop.
Let’s talk tradeoffs.
Let’s talk performance.
Let’s talk design.
Let’s talk about that bug.
Let’s brainstorm.
Let’s riff on it.
Let’s jam on some code.
Let’s hack on something.
Let’s noodle on it.
Let’s play with it.
Let’s kick the tires.
Let’s take it for a spin.
Let’s give it a shot.
Let’s take a crack at it.
Let’s take the first step.
Let’s pick up where you left off.
Let’s continue the journey.
Let’s finish what we started.
Let’s close the loop.
Let’s tie up loose ends.
Let’s check it off.
Let’s get it done.
Let’s call it done.
Let’s make it official.
Let’s make it live.
Let’s go to production.
Let’s go build.
Code awaits.
Greatness awaits.
Progress awaits.
Your users await.
Something great is about to happen.
Something new is about to begin.
This is where the magic happens.
This is where ideas become apps.
This is your space to build.
This is your moment.
This chat is ready.
Here’s to great code.
Here’s to clean commits.
Here’s to shipping.
Here’s to the builders.
Here’s to the dreamers.
Here’s to the next release.
Cheers to clean code.
Raise a mug to the build.
Toast to the tests.
To infinity and beyond the backlog.
Beyond the bug lies the feature.
Behind every bug is a lesson.
Behind every great product is a lot of commits.
Under the hood, it’s all ideas.
Over the hump, into the flow.
Across the stack, one layer at a time.
Around the bug, through the code.
Below the surface, clean code.
Within reach: your next feature.
Within reach: a green build.
On the menu today: features.
On the agenda: shipping.
Up next: something great.
Coming up: your best commit yet.
Now playing: focus mode.
Now serving: fresh code.
Now accepting: ideas, bugs and dreams.
Open for bugs.
Open for business.
Open source, open mind.
Always learning.
Always shipping.
Never stop building.
Never stop learning.
Never stop shipping.
Onward.
Forward.
Onward to the next commit.
Forward to the next feature.
`.trim().split('\n');
const boardGreeting = () => BOARD_GREETINGS[Math.floor(Math.random() * BOARD_GREETINGS.length)];

/* ----- Holidays: the signature sky (launch and Home) takes the day's colours (launch.css) ----- */
// Month-day keys as in GREET_DATES. main.js has the same list for the splash window, which runs no scripts.
const HOLIDAYS: Record<string, string> = {
  '1-1': 'newyear',
  '2-14': 'valentine',
  '4-1': 'aprilfools',
  '10-31': 'halloween',
  '12-25': 'christmas',
};
const holiday = HOLIDAYS[dayKey(new Date())] ?? null;
if (holiday) document.documentElement.dataset.holiday = holiday;

// New Year's Day: fireworks over Home. Rockets climb from the bottom and burst into sparks that fall and fade. It
// draws only while Home is on screen and the window is visible, and not at all with reduced motion.
function startFireworks(): void {
  const canvas = $<HTMLCanvasElement>('#homeFireworks');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  canvas.classList.remove('hidden');
  const COLORS = ['#ffd166', '#ff6b6b', '#4dd4ff', '#b28dff', '#7cf29a', '#ffffff', '#ff9ff3'];
  type Spark = { x: number; y: number; vx: number; vy: number; life: number; color: string };
  type Rocket = { x: number; y: number; vy: number; top: number; color: string };
  let sparks: Spark[] = [], rockets: Rocket[] = [];
  let w = 0, h = 0, last = 0, nextLaunch = 0, frame = 0;
  // Not under the power saver, nor behind another window (power.ts).
  const onHome = () => !decorResting() && !$('#onboard').classList.contains('hidden') && !$('.home-step').classList.contains('hidden');
  const fit = () => {
    const dpr = devicePixelRatio || 1;
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const burst = (r: Rocket) => {
    const n = 90 + Math.floor(Math.random() * 50);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, speed = 2 + Math.random() * 3.5;
      sparks.push({ x: r.x, y: r.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: 1, color: Math.random() < .2 ? '#ffffff' : r.color });
    }
  };
  const step = (t: number) => {
    frame = 0;
    if (!onHome()) { sparks = []; rockets = []; last = 0; ctx.clearRect(0, 0, w, h); return; } // the watcher below starts it again
    if (canvas.clientWidth !== w || canvas.clientHeight !== h) fit();
    const k = last ? Math.min(3, (t - last) / 16.7) : 1; // in 60fps frames, so a slow frame doesn't slow the show
    last = t;
    if (t >= nextLaunch) {
      rockets.push({ x: w * (.15 + Math.random() * .7), y: h, vy: -(7 + Math.random() * 3), top: h * (.12 + Math.random() * .3), color: COLORS[Math.floor(Math.random() * COLORS.length)] });
      nextLaunch = t + 350 + Math.random() * 700;
    }
    // Last frame fades out rather than clearing, so rockets and sparks leave short trails.
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0, 0, 0, .22)';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'lighter';
    rockets = rockets.filter(r => {
      r.y += r.vy * k;
      ctx.fillStyle = r.color;
      ctx.beginPath(); ctx.arc(r.x, r.y, 2.5, 0, Math.PI * 2); ctx.fill();
      if (r.y > r.top) return true;
      burst(r);
      return false;
    });
    sparks = sparks.filter(s => {
      s.vy += .05 * k; s.vx *= .985; s.vy *= .985;
      s.x += s.vx * k; s.y += s.vy * k;
      s.life -= .009 * k;
      if (s.life <= 0) return false;
      ctx.globalAlpha = s.life;
      ctx.fillStyle = s.color;
      ctx.beginPath(); ctx.arc(s.x, s.y, 2.6, 0, Math.PI * 2); ctx.fill();
      return true;
    });
    ctx.globalAlpha = 1;
    frame = requestAnimationFrame(step);
  };
  // Starts the show whenever Home comes up; it stops itself when Home goes.
  decorInterval(() => { if (!frame && onHome()) frame = requestAnimationFrame(step); }, 500);
}
if (holiday === 'newyear') startFireworks();

// The thinking label's status words (agents.ts shows one, then a new one every few seconds): 1,268 of them, like
// "Contemplating", "Pondering" or "Noodling".
const STATUS_WORDS: string[] = 'Absorbing Abstracting Accelerating Accessorizing Acclimating Accomplishing Accumulating Achieving Activating Actualizing Adapting Adjusting Admiring Advancing Advising Aggregating Aiming Aligning Allocating Alphabetizing Amalgamating Amassing Amplifying Analyzing Anchoring Animating Annotating Anticipating Appraising Appreciating Approximating Architecting Arranging Articulating Ascending Assembling Assessing Assimilating Assorting Attuning Auditing Augmenting Authoring Automating Awakening Apprehending Ambling Annealing Appending Archiving Arpeggiating Accompanying Abseiling Airbrushing Alchemizing Amending Ascertaining Attaching Acquiring Arbitrating Babbling Backpacking Baking Balancing Ballooning Bantering Barnstorming Bartering Basking Batching Beaming Beatboxing Beavering Bedazzling Beekeeping Befriending Beholding Benchmarking Bewitching Biking Billowing Birdwatching Blazing Blending Blooming Blossoming Blueprinting Bobbing Boogying Bootstrapping Bouncing Braiding Brainstorming Branching Breezing Brewing Bridging Brightening Broiling Brushing Bubbling Budding Budgeting Buffering Building Bundling Burnishing Bustling Buzzing Barbecuing Basting Blanching Braising Browning Brining Bopping Breakdancing Burrowing Bounding Bicycling Boating Beading Binding Blacksmithing Bookbinding Brazing Bookkeeping Briefing Blogging Bowling Bouldering Breathing Blinking Broadcasting Bebopping Calculating Calibrating Calligraphing Campaigning Camping Canoeing Capturing Caramelizing Carving Cascading Cataloging Catapulting Celebrating Centering Cerebrating Channeling Charting Chiseling Choreographing Chugging Churning Circling Clarifying Classifying Climbing Clustering Coalescing Coaxing Coding Cogitating Collaborating Collating Collecting Coloring Combining Combobulating Comparing Compiling Composing Composting Computing Concentrating Conceptualizing Concocting Conducting Configuring Conjuring Connecting Considering Constructing Consulting Contemplating Converging Converting Cooking Coordinating Correlating Crafting Cranking Creating Crocheting Crunching Crystallizing Cultivating Curating Customizing Conceiving Conferring Conjecturing Chopping Curing Chanting Crooning Chirping Cooing Crackling Cresting Cartwheeling Commuting Cruising Cantering Coasting Careening Casting Caching Catalyzing Centrifuging Compressing Containerizing Charming Checking Communicating Copywriting Correcting Corresponding Captioning Chronicling Copyediting Caving Constellating Chilling Cozying Chuckling Cheering Clapping Carrying Cementing Charging Chasing Clearing Coiling Completing Condensing Conserving Consolidating Contouring Conveying Cushioning Cycling Cartooning Caricaturing Certifying Dabbling Dancing Dashing Daydreaming Debating Debugging Deciphering Decoding Decorating Deducing Defragmenting Delegating Deliberating Delighting Delving Designing Detailing Detangling Detecting Determining Developing Devising Diagnosing Diagramming Digesting Digging Dipping Discerning Discovering Dissecting Distilling Diving Divining Doodling Drafting Drawing Dreaming Drifting Drumming Dusting Dicing Drizzling Darning Dyeing Darting Dawdling Dillydallying Decrypting Deploying Diffusing Digitizing Debouncing Diffing Dowsing Discombobulating Dictating Documenting Dribbling Decompressing Decluttering Defining Delivering Demystifying Depicting Deriving Describing Dispatching Displaying Distributing Diversifying Dovetailing Downloading Duplicating Easing Echoing Editing Effervescing Elaborating Elevating Elucidating Embarking Embellishing Embroidering Emerging Emulating Enchanting Encoding Energizing Engineering Engraving Enhancing Enlightening Enriching Envisioning Equalizing Estimating Evaluating Evolving Examining Excavating Executing Exercising Experimenting Explaining Exploring Extracting Extrapolating Eddying Expediting Embossing Enameling Etching Electrifying Encrypting Enumerating Evaporating Emailing Embedding Emboldening Encapsulating Encircling Enlarging Ensuring Entwining Equipping Establishing Exchanging Expanding Expressing Extending Fabricating Factoring Fashioning Fathoming Fermenting Fetching Fiddling Figuring Filtering Finagling Fishing Flexing Flickering Floating Flourishing Flowing Fluttering Focusing Folding Foraging Forecasting Forging Formulating Fostering Framing Freewheeling Frolicking Frosting Flipping Frying Fizzing Flaring Frothing Foaming Ferrying Felting Firing Formatting Flowering Fencing Fielding Filing Finalizing Forwarding Footnoting Feasting Fastening Fitting Fixing Forming Fortifying Fueling Furnishing Fusing Flibbertigibbeting Galloping Gardening Gathering Gauging Generating Germinating Gilding Gleaming Gliding Glimmering Glistening Glowing Grafting Grappling Gravitating Grazing Grilling Grinding Grokking Grooming Grooving Growing Guessing Guiding Gleaning Grasping Garnishing Glazing Grating Galumphing Gamboling Gusting Glittering Gushing Gallivanting Globetrotting Glassblowing Gluing Graphing Golfing Gazing Giggling Grinning Gearing Glimpsing Grouping Guarding Hammering Handcrafting Harmonizing Harnessing Harvesting Hashing Hatching Herding Hiking Honing Hopping Hovering Humming Hustling Hydrating Hypothesizing Hoeing Hibernating Hurtling Hemming Highlighting Headlining Hobnobbing Honking Hurdling Handling Hinging Hoisting Hooking Ideating Identifying Igniting Illuminating Illustrating Imagining Imbuing Improvising Incubating Indexing Inferring Infusing Initializing Innovating Inspecting Inspiring Integrating Interlacing Interpreting Interweaving Intuiting Inventing Investigating Invigorating Iterating Inquiring Introspecting Icing Inking Inlaying Interpolating Ionizing Interviewing Inventorying Itemizing Imprinting Improving Inflating Informing Installing Interconnecting Interlocking Introducing Jamming Jazzing Jiggling Jitterbugging Jogging Joining Jotting Journaling Journeying Juggling Jumping Juxtaposing Juicing Julienning Jiving Jaunting Jetting Jetsetting Jesting Joking Jousting Justifying Kayaking Kindling Kneading Knitting Knotting Kerning Labeling Lacing Landscaping Lassoing Lathering Laughing Launching Layering Leafing Learning Leavening Leaping Levitating Lifting Lingering Linking Listening Loading Locating Logging Looping Lounging Ladling Lettering Lacquering Laminating Linting Listing Lazing Leveling Leveraging Lining Lollygagging Machining Manifesting Mapping Marinating Marveling Masterminding Matching Materializing Maximizing Meandering Measuring Meditating Mellowing Memorizing Mending Mentoring Merging Mesmerizing Metabolizing Mingling Miniaturizing Mixing Modeling Modulating Molding Monitoring Morphing Mosaicking Moseying Motivating Mulling Multiplying Musing Mustering Marshaling Mashing Mincing Munching Moonwalking Mulching Migrating Misting Marching Mountaineering Marbling Magnetizing Multiplexing Memoizing Minifying Managing Magnifying Maintaining Marking Mediating Melding Mirroring Mobilizing Moderating Mounting Navigating Negotiating Nestling Networking Nibbling Nodding Noodling Normalizing Noticing Nourishing Nudging Nurturing Nesting Needlepointing Noting Narrating Napping Narrowing Notching Observing Optimizing Orbiting Orchestrating Organizing Orienting Originating Oscillating Outlining Overhauling Opining Orienteering Onboarding Opening Outfitting Overlaying Packing Paddling Painting Parsing Partitioning Pathfinding Patterning Pedaling Peeking Percolating Perfecting Perusing Philosophizing Photographing Piecing Piloting Pinpointing Pioneering Pirouetting Pivoting Plaiting Planning Planting Playing Pleating Plotting Plucking Plumbing Poaching Polishing Pollinating Pondering Pontificating Popping Positioning Postulating Practicing Prancing Predicting Preparing Pressing Prioritizing Probing Processing Programming Projecting Prospecting Prototyping Pruning Puttering Puzzling Perceiving Peeling Pickling Plating Pureeing Proofing Picnicking Photosynthesizing Purring Pouncing Parachuting Paragliding Patching Patchworking Planing Potting Printing Papermaking Parallelizing Pinging Polymerizing Prefetching Profiling Polyfilling Prestidigitating Pootling Paginating Paraphrasing Presenting Proofreading Publishing Punning Pitching Pottering Pairing Parceling Pasting Piling Pinning Placing Plugging Pointing Pooling Portioning Powering Prepping Priming Producing Propelling Propping Protecting Providing Pumping Purifying Quantifying Quarrying Questing Questioning Quilting Querying Quantizing Quipping Quickening Radiating Rafting Rambling Ranking Rationalizing Reading Realigning Reasoning Recalibrating Recapping Reckoning Recollecting Reconciling Rediscovering Refactoring Refining Reflecting Reformulating Regrouping Rehearsing Reimagining Rejuvenating Relaxing Remixing Rendering Reorganizing Repotting Researching Resolving Restoring Retrieving Reticulating Revamping Reviewing Revising Revitalizing Rhyming Riffing Ripening Roaming Roasting Rolling Rotating Rowing Ruminating Running Realizing Recalling Rethinking Reducing Rising Rocking Raking Rooting Romping Rippling Racing Rappelling Rocketing Riveting Rasterizing Recursing Recompiling Refreshing Replicating Routing Recording Reporting Reformatting Rewording Rewriting Recounting Reminiscing Riddling Rejoicing Resting Rebuilding Recharging Reconnecting Recycling Redesigning Redrawing Refilling Reflowing Refocusing Rejigging Relaying Remodeling Renewing Reorienting Repairing Rephrasing Replenishing Reshaping Resizing Restocking Restructuring Retooling Retracing Reworking Rewiring Rigging Rinsing Rounding Sailing Sampling Sauteing Savoring Scaffolding Scanning Scheming Schlepping Scouting Scribbling Scripting Sculpting Searching Seasoning Seeding Sequencing Shaping Sharpening Shimmering Shimmying Shuffling Sifting Simmering Simplifying Simulating Singing Sketching Skating Skimming Sleuthing Smoothing Snorkeling Soaring Solving Sorting Sowing Sparkling Spelunking Spinning Spiraling Splicing Sprouting Stacking Steeping Stewing Stitching Storyboarding Strategizing Streamlining Strolling Strumming Structuring Studying Summarizing Surfing Surveying Sussing Swirling Synchronizing Synthesizing Scrutinizing Speculating Surmising Scrambling Searing Sieving Slicing Steaming Stirring Stuffing Sweetening Spritzing Sprinkling Snacking Serenading Swaying Swinging Syncopating Sashaying Skipping Strutting Scampering Scurrying Shining Splashing Swashbuckling Surging Scooting Skateboarding Skiing Skydiving Sledding Snowboarding Snowshoeing Sprinting Swimming Sauntering Sanding Sawing Screenprinting Sewing Silversmithing Soldering Stamping Staining Stenciling Scrapbooking Shading Sandboxing Scaling Scheduling Serializing Sharding Spawning Splitting Stabilizing Streaming Subdividing Syncing Spellcasting Stargazing Summoning Smooshing Schmoozing Skedaddling Scoping Sourcing Specifying Stapling Storytelling Subtitling Somersaulting Stretching Spacewalking Snoozing Sunning Smiling Sealing Securing Selecting Separating Setting Settling Shepherding Sizing Snapping Softening Spacing Spanning Sparking Spooling Spreading Squaring Staging Steadying Steering Stocking Straightening Strengthening Stringing Supporting Sweeping Switching Tabulating Tackling Tailoring Tallying Tangoing Tapping Tasting Teaching Tempering Testing Theorizing Thinking Threading Tidying Tinkering Toasting Toggling Tracing Tracking Trailblazing Transcribing Transforming Translating Transmuting Traveling Trekking Triangulating Trimming Troubleshooting Tuning Tweaking Twirling Typing Tenderizing Tossing Tending Tilling Transplanting Twinkling Trickling Teleporting Tobogganing Touring Traipsing Trotting Tiling Tinsmithing Texturing Tessellating Tokenizing Transcoding Transpiling Traversing Templating Theming Typesetting Transfiguring Tagging Timeboxing Totaling Tumbling Telescoping Tapering Tethering Thickening Tightening Tinting Topping Transferring Transmitting Tucking Twining Tiptoeing Twisting Uncovering Understanding Unearthing Unfolding Unfurling Unifying Unlocking Unpacking Unraveling Unscrambling Untangling Unwinding Updating Upgrading Uplifting Unzipping Uploading Underlining Upholstering Uncorking Unboxing Unbundling Unspooling Unveiling Unwrapping Upcycling Ushering Validating Vaulting Venturing Verifying Vibing Visualizing Vocalizing Voyaging Varnishing Veneering Vectorizing Versioning Virtualizing Versifying Volleying Waddling Wafting Wandering Waltzing Warming Weaving Whisking Whistling Whittling Whirring Winding Wizarding Wondering Woodworking Working Wrangling Wrapping Writing Weighing Whipping Warbling Wiggling Wobbling Watering Weeding Whirling Wayfaring Windsurfing Whizzing Whooshing Welding Woodcarving Watercoloring Wireframing Wibbling Wordsmithing Wisecracking Warping Waving Winking Washing Weatherproofing Wedging Wending Whetting Widening Wiring Yodeling Yachting Zigzagging Zipping Zooming Zesting Zhuzhing Ziplining'.split(' ');
