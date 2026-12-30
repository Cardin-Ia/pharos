export type Tone = 'tease' | 'chat' | 'argue' | 'help' | 'prank' | 'photobomb' | 'catch' | 'tag' | 'race' | 'fight' | 'trade' | 'fish' | 'work' | 'dance' | 'nap' | 'party'

export type Who = 'wick' | 'gus' | 'pinch' | 'bob' | 'otto' | 'pip' | 'finn' | 'mochi' | 'pearl' | 'rusty' | 'skipper' | 'nova' | 'inky' | 'pebble' | 'echo' | 'barnaby' | 'wisp'

export interface Talk {
  tone: Tone
  /** speakers alternate a, b, a ... unless a line starts with "b:" or "a:" */
  lines: string[]
  a?: Who
  b?: Who
}

export const BANTER: Talk[] = [
  { tone: 'chat', a: 'wisp', b: 'wick', lines: ['Two rings from the fog.', 'I see a little boat.', 'One flash for home?', 'There. They waved back!'] },
  { tone: 'fish', a: 'wisp', b: 'bob', lines: ['Something tugged my line.', 'That was me.', 'What did I catch?', 'Your own bell.'] },
  { tone: 'prank', a: 'gus', b: 'wisp', lines: ['Go through the door and say boo.', 'Boo.', 'How did you get behind me?', 'You said through.'] },
  { tone: 'tease', lines: ['Is that your brave face?', "It's my lunch face.", 'Terrifying.'] },
  { tone: 'tease', lines: ['Nice hat.', "That's my head.", 'Even better.'] },
  { tone: 'tease', lines: ['You swim funny.', 'You watch funny.'] },
  { tone: 'tease', lines: ['You snore in tune.', 'Which tune?', 'All of them.'] },
  { tone: 'tease', lines: ['Big plans today?', 'Enormous.', 'Same rock?', 'Same rock.'] },

  { tone: 'chat', lines: ['What do clouds taste like?', 'Wet.', "You've tried?", 'Tall wave.'] },
  { tone: 'chat', lines: ["How's your day?", 'Round.', 'Round?', 'I went in circles.'] },
  { tone: 'chat', lines: ["What's your wish?", 'Another wish.', 'Oh, clever.'] },
  { tone: 'chat', lines: ['Seen the moon?', 'Only half.', "I'll look for the rest."] },
  { tone: 'chat', lines: ['Do you name the waves?', 'Just the regulars.'] },

  { tone: 'argue', lines: ["That's my spot.", 'It moved.', "It's a boat."] },
  { tone: 'argue', lines: ['The sea is blue.', 'Green.', 'Ask the sea.', 'It said shh.'] },
  { tone: 'argue', lines: ['I was here first.', 'I was here yesterday.', 'Fair.'] },
  { tone: 'argue', lines: ["That's a hill.", "It's a sleeping whale.", "Hills don't snore?", 'Exactly.'] },
  { tone: 'argue', lines: ['Left.', 'My left?', 'How many have you got?'] },

  { tone: 'help', lines: ['Hold this end?', "I've got it.", "That's my end.", "We're very close."] },
  { tone: 'help', lines: ['Need a lift?', 'Just my spirits.', "You're brilliant."] },
  { tone: 'help', lines: ["I'm stuck.", 'Wiggle.', 'We both are now.', 'Wiggle together.'] },
  { tone: 'help', lines: ['Can you tie a bow?', 'On what?', 'Me.', 'Special occasion?'] },
  { tone: 'help', lines: ['Lost something?', 'My place.', 'We were at the funny bit.'] },

  { tone: 'prank', lines: ["Pretend you're a rock.", 'Why?', 'The rocks are watching.'] },
  { tone: 'prank', lines: ['I put eyes on your cup.', 'It looks worried.', 'You drink a lot.'] },
  { tone: 'prank', lines: ["There's a fish behind you.", "We're in the sea.", "Good, it's blending in."] },
  { tone: 'prank', lines: ['I hid your shadow.', 'Where?', 'Under you.', 'Genius.'] },
  { tone: 'prank', lines: ['Quick, act natural.', 'Like this?', 'Less natural.'] },

  { tone: 'photobomb', lines: ['Say cheese.', 'Behind you?', 'Especially behind me.'] },
  { tone: 'photobomb', lines: ['Just a nice sunset photo.', 'With me.', 'I see that.'] },
  { tone: 'photobomb', lines: ['Hold still.', 'Am I in it?', "You're all of it."] },
  { tone: 'photobomb', lines: ['Was that your good side?', 'That was my elbow.', 'Print two.'] },
  { tone: 'photobomb', lines: ['Who popped up in my picture?', 'The blur?', 'Yes.', 'My finest work.'] },

  { tone: 'catch', lines: ['Catch this bubble.', 'Got it.', 'Where?', 'Briefly.'] },
  { tone: 'catch', lines: ['Ready?', 'Throw it high.', 'How high?', 'Come back.'] },
  { tone: 'catch', lines: ['Over here.', 'Eyes open.', 'Mouth too?', "It's a ball."] },
  { tone: 'catch', lines: ['Nice catch.', 'Pure skill.', 'You were asleep.', 'Deep skill.'] },
  { tone: 'catch', lines: ['Throw it back.', 'It likes me.', "It's a shell.", "We're close."] },

  { tone: 'tag', lines: ["Tag. You're it.", "I'm what?", 'It.', 'Finally.'] },
  { tone: 'tag', lines: ['No tagging on base.', "Where's base?", "Where I'm standing."] },
  { tone: 'tag', lines: ['Got you.', 'That was my reflection.', "It's very slow."] },
  { tone: 'tag', lines: ['Chase me.', "I'm counting.", 'To what?', 'Dinner.'] },
  { tone: 'tag', lines: ["You're it again.", 'I retire undefeated.', "That's not how it works."] },

  { tone: 'race', lines: ['First to the buoy?', 'Which one?', "The one I'm near."] },
  { tone: 'race', lines: ['Ready, set, go.', 'Wrong way.', 'Scenic route.'] },
  { tone: 'race', lines: ['Dead heat.', 'My nose won.', 'Congratulations to your nose.'] },
  { tone: 'race', lines: ['Race you home.', 'We live here.', 'Draw.'] },
  { tone: 'race', lines: ['How many laps?', 'One more.', 'You said that last lap.'] },

  { tone: 'fight', lines: ['En garde.', 'With spoons?', 'Dessert duel.'] },
  { tone: 'fight', lines: ['Put them up.', 'Both?', 'How many are there?'] },
  { tone: 'fight', lines: ['I challenge you.', 'To what?', 'A staring contest.', 'Blink.'] },
  { tone: 'fight', lines: ['Pillow fight?', 'I brought a cushion.', 'Heavy artillery.'] },
  { tone: 'fight', lines: ['I yield.', "I haven't swung yet.", 'Impeccable timing.'] },

  { tone: 'trade', lines: ['Two shells for a ribbon?', 'Three.', 'Two and a secret.', 'Sold.'] },
  { tone: 'trade', lines: ['Swap seats?', 'Yours is wet.', 'So is yours.', 'Good deal.'] },
  { tone: 'trade', lines: ["I'll trade you this pebble.", 'For?', 'A slightly different pebble.'] },
  { tone: 'trade', lines: ['One song for a snack.', 'Sing first.', 'Snack first.', 'Duet?'] },
  { tone: 'trade', lines: ['Want half my lunch?', 'For half of mine?', "Now it's a feast."] },

  { tone: 'fish', lines: ['Any bites?', 'Just my sandwich.'] },
  { tone: 'fish', lines: ['Got a big one.', "That's your anchor.", 'Strong little thing.'] },
  { tone: 'fish', lines: ['What bait are you using?', 'Compliments.', 'Working?', "They're blushing."] },
  { tone: 'fish', lines: ['Keep the line still.', 'Tell the fish.'] },
  { tone: 'fish', lines: ['I caught a boot.', 'Throw it back?', 'Wait for the other one.'] },

  { tone: 'work', lines: ['Pass the pencil.', 'Sharp end first?', 'Surprise me.', 'Actually, no.'] },
  { tone: 'work', lines: ["I'll do the lifting.", "I'll do the counting.", 'One.', 'Good team.'] },
  { tone: 'work', lines: ["What's on the list?", 'Make a list.', 'Cross it off.'] },
  { tone: 'work', lines: ['Hold the ladder.', 'Going up?', 'Eventually.'] },
  { tone: 'work', lines: ['Is it straight?', 'Tilt your head.', 'Perfect.'] },

  { tone: 'dance', lines: ['One two three.', 'Which foot?', 'Any foot.', 'Yours it is.'] },
  { tone: 'dance', lines: ['Spin me.', 'Still spinning?', 'I can see yesterday.'] },
  { tone: 'dance', lines: ["What's that move?", 'A cramp.', 'Catchy.'] },
  { tone: 'dance', lines: ['Follow my lead.', "You're going backwards.", 'So far so good.'] },
  { tone: 'dance', lines: ['Hear that beat?', "That's the washing machine.", "It's got rhythm."] },

  { tone: 'nap', lines: ['Save me a pillow.', "I'm on it.", 'I see that.'] },
  { tone: 'nap', lines: ['Wake me in five.', 'Minutes?', 'Dreams.'] },
  { tone: 'nap', lines: ['Are you asleep?', 'Ask me later.'] },
  { tone: 'nap', lines: ['Move over a bit.', "There's a whole beach.", "This bit's warm."] },
  { tone: 'nap', lines: ['You make a good pillow.', 'You make a good hat.'] },

  { tone: 'party', lines: ['Who invited the tide?', 'It brought ice.', 'Let it in.'] },
  { tone: 'party', lines: ['More balloons?', 'We have bubbles.', 'Classy.'] },
  { tone: 'party', lines: ["Where's the cake?", 'Under the candles.', 'There are a lot.', 'Old cake.'] },
  { tone: 'party', lines: ['Make a toast.', 'To us.', 'I meant bread.'] },
  { tone: 'party', lines: ['Is this a surprise party?', 'It is now.', 'Surprise!'] },

  { tone: 'tease', a: 'gus', b: 'pinch', lines: ['My new hat fits beautifully.', 'Um. My hat.', 'We have so much in common.'] },
  { tone: 'chat', a: 'wick', b: 'finn', lines: ['Have you eaten?', 'I ate a wave.', 'Something with corners, dear.'] },
  { tone: 'argue', a: 'gus', b: 'rusty', lines: ["I've told you a million times.", 'Seventeen.', 'A million and one.', 'Eighteen.'] },
  { tone: 'help', a: 'wick', b: 'pinch', lines: ['Scarf tight enough?', "Um. I can't turn.", 'There. Now try sideways.'] },
  { tone: 'prank', a: 'gus', b: 'pinch', lines: ['Looking for something?', 'My hat has feet.', 'Fast ones.'] },
  { tone: 'photobomb', a: 'inky', b: 'bob', lines: ['My portrait of solitude.', "I'm in it.", 'My portrait of disappointment.'] },
  { tone: 'catch', a: 'otto', b: 'rusty', lines: ['Eight catches in a second.', 'Seven.', 'Count the one behind you.', 'Eight.'] },
  { tone: 'tag', a: 'finn', b: 'mochi', lines: ["You're it!", 'Mmm.', 'You have to chase me.', 'In my dream I won.'] },
  { tone: 'race', a: 'pip', b: 'finn', lines: ['On my whistle.', "I'm already there!", "That's the start.", 'Great start then.'] },
  { tone: 'fight', a: 'pinch', b: 'gus', lines: ['Um. I demand a duel.', 'Winner gets the hat?', "It's already mine.", 'High stakes.'] },
  { tone: 'trade', a: 'gus', b: 'pinch', lines: ['Your hat for one chip.', 'Um. You give me both.', 'Hard bargain.', 'And the scarf.'] },
  { tone: 'fish', a: 'echo', b: 'bob', lines: ['What did it say? Was it big?', 'Yes.', 'Yes to which?', 'Yes.'] },
  { tone: 'work', a: 'rusty', b: 'otto', lines: ['You have nine pencils.', 'Eight.', 'Check behind your ear.', 'Whose ear is that?'] },
  { tone: 'dance', a: 'pearl', b: 'pebble', lines: ['Was that a new step?', 'I fell twice.', 'Do it again on the chorus.'] },
  { tone: 'nap', a: 'wick', b: 'mochi', lines: ['Tucked in, dear?', 'Mmm.', "You're on top of the blanket.", 'Tuck the blanket in.'] },
  { tone: 'party', a: 'echo', b: 'nova', lines: ["Don't tell me the surprise.", "I won't.", "How did you know I'd ask?", 'You ask tomorrow too.'] },
  { tone: 'tease', a: 'bob', b: 'gus', lines: ['Nice hat.', 'Thanks. Custom fit.', 'For a crab.'] },
  { tone: 'chat', a: 'nova', b: 'skipper', lines: ['Still got that blue marble?', 'Lost it fifty years ago.', 'Check your shell on Tuesday.'] },
  { tone: 'argue', a: 'pip', b: 'finn', lines: ['I won by a beak.', 'I won by a tooth.', 'Your tooth was in my lane.'] },
  { tone: 'help', a: 'barnaby', b: 'pebble', lines: ["Climb on. I'll carry you.", 'What if I fall off?', "I'll be underneath."] },
  { tone: 'prank', a: 'nova', b: 'rusty', lines: ['I changed your random number.', 'To what?', 'Six.', 'How did you do that?'] },
  { tone: 'photobomb', a: 'gus', b: 'pinch', lines: ['Smile for the camera.', "Um. That's evidence.", 'Delete the hat bit.'] },
  { tone: 'catch', a: 'wick', b: 'otto', lines: ['Catch, dear.', 'Eight little mittens?', "It's cold.", "You've labelled them."] },
  { tone: 'tag', a: 'mochi', b: 'pip', lines: ['Tag.', 'You moved in your sleep.', 'Personal best?'] },
  { tone: 'race', a: 'finn', b: 'pip', lines: ['Rematch. No ice.', 'Fine. No water.', 'So we run?', 'We waddle.'] },
  { tone: 'fight', a: 'inky', b: 'bob', lines: ['My ink! A mortal wound!', 'Leaky pen.', 'A mortal pen!'] },
  { tone: 'trade', a: 'pearl', b: 'inky', lines: ['A tune for a drop of ink?', 'One drop? My very soul?', 'Two drops?', 'Deal.'] },
  { tone: 'fish', a: 'barnaby', b: 'finn', lines: ['Anything on the line?', 'A terrifying shark.', 'Need help getting free?', 'Yes please.'] },
  { tone: 'work', a: 'wick', b: 'rusty', lines: ['Time for your break.', 'I require no breaks.', 'I cut the oil cake into squares.', 'Break commencing.'] },
  { tone: 'dance', a: 'echo', b: 'bob', lines: ['Come on, just one move.', 'Done.', 'I missed it.', 'Shame.'] },
  { tone: 'nap', a: 'nova', b: 'mochi', lines: ["You're dreaming of toast.", 'Mmm. How do you know?', "I'm the butter."] },
  { tone: 'party', a: 'pinch', b: 'gus', lines: ['Oh. You brought my hat back.', 'Look inside.', 'A cake?', 'Happy hat day.'] },
]
