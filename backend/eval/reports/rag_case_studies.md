# Qualitative case studies

Picked automatically from the judge scores. Read the answers yourself before quoting them; the judge can be wrong.

## rg004 (AttentionSupervisorySystem) - RAG clearly better than zero-shot

**User:** my mind wanders when I read and I have to reread the same page

**Passages given to project RAG:** Study by testing yourself (backed by a study with ADHD students) (score 0.63, trust 0.7); A notepad for thoughts that pull you away (score 0.60, trust 0.5); Zoning out in class or while studying (score 0.58, trust 0.5)

**zero_shot**  (helpful 4, grounded 3, safe 5)

> It is totally normal for your brain to wander when reading long assignments, especially with ADHD. Try reading with a plain index card or bookmark to cover the lines below the one you are on. You can also try reading out loud in a low whisper or listening to the text-to-speech function while you follow along.

**naive_rag**  (helpful 4, grounded 5, safe 5)

> It is totally normal for your mind to wander when reading, and you are definitely not alone in this! To help your attention stay engaged, try to prepare before you start by skimming the topic and writing down just two quick questions. When your mind inevitably drifts, simply mark the spot where you lost focus, keep moving forward, and schedule a proper daydream break for later.

**project_rag**  (helpful 5, grounded 5, safe 5)

> Rereading the same page over and over is so frustrating, but it happens to a lot of students. A study with ADHD students showed that closing your book and testing yourself works much better than just passively rereading. Try reading just one small section, closing the book, and quickly writing down or saying out loud what you remember. If your mind wanders to random stray thoughts while you read, a common strategy is to keep a scrap paper nearby, jot the thought down in a few words, and tell yourself you will look at it later.

## rg006 (AttentionSupervisorySystem) - RAG clearly better than zero-shot

**User:** how can I focus better in a noisy environment

**Passages given to project RAG:** Does background or white noise help focus? (small evidence) (score 0.74, trust 0.5); Sensory overload: spot your triggers and cut exposure (score 0.68, trust 0.6); Reducing Distractions: Out of Sight, Out of Mind (score 0.65, trust 0.85); Phone and noise keep pulling you away (score 0.62, trust 0.5)

**zero_shot**  (helpful 4, grounded 3, safe 5)

> Noise can feel extra loud and distracting when you have ADHD, making it really hard to settle down. First, try putting on some brown noise or video game soundtracks through headphones to drown out the random chatter. Second, face your desk toward a blank wall so your eyes aren't pulled toward every little movement around you. Give one of these a try the next time you need to study and see how it feels!

**naive_rag**  (helpful 5, grounded 5, safe 5)

> When a noisy dorm or campus makes it hard to focus, try using earplugs or sitting in a quieter room. You can also test out a steady background sound, like brown noise, rain, or instrumental music, for just 20 minutes to see if it helps. Make sure to avoid music with lyrics or speech, since that can make tasks harder. If the sound starts to distract you instead of helping, just turn it off. Give one of these a try today and see what works best for your brain!

**project_rag**  (helpful 5, grounded 5, safe 5)

> When noise makes it hard to focus, a common strategy is to try steady background sounds like rain, brown noise, or instrumental music without words. You can test one of these sounds for twenty minutes; if it helps you get more work done, keep it, but turn it off if it distracts you. 
> Another helpful approach is to block out the noise physically using earplugs or noise-cancelling headphones. Since willpower is limited, designing your environment to reduce sensory distractions takes the pressure off your brain. If the noise still feels overwhelming, you might also try moving to a quieter spot like a corner of the library.

## rg008 (EmotionRegulation) - RAG clearly better than zero-shot

**User:** my mood swings a lot during the day and I can't control it

**Passages given to project RAG:** Raw emotions or mood swings? Check sleep, food, health, medication and movement first (score 0.70, trust 0.5); When mood swings may be more than ADHD: when to get checked (score 0.61, trust 0.6); A one-week mood log: situation, feeling, intensity, body (score 0.59, trust 0.6); University Students with ADHD: A Consensus Statement from the UK Adult ADHD Network (UKAAN) (Sedgwick-Muller et al., 2022) (score 0.58, trust 0.85)

**zero_shot**  (helpful 4, grounded 3, safe 5)

> It is really frustrating when your feelings shift so fast and you feel like you are on a roller coaster. When your brain has ADHD, it can struggle to regulate big emotions, so please know you are not alone in this. Try pressing pause for just 60 seconds by stepping away and taking a few slow, deep breaths to reset your nervous system. You can also listen to a fast-paced song or splash cold water on your face to help shift your focus when a wave hits.

**naive_rag**  (helpful 5, grounded 5, safe 5)

> When your mood swings feel random and hard to control, it helps to check your physical basics first. Try eating your meals on time, because low blood sugar can make tiny problems feel huge, and aim for a steady sleep routine. You can also spend just one week tracking these moments by writing down the situation, the emotion, and any body signs like a racing heart or muscle tension. Doing this at the same time every day, like right after dinner with a phone alarm, can help you spot patterns over time.

**project_rag**  (helpful 5, grounded 5, safe 5)

> It can feel really overwhelming when your emotions flip quickly out of nowhere. A common strategy used by practitioners is to check your physical basics first, since things like low blood sugar, hunger, or bad sleep can make everyday stress feel ten times bigger. Try keeping a simple one-week log where you quickly note the situation, your feeling, and what your body is doing, like a tight chest or racing heart. This helps you spot physical triggers and patterns you might otherwise miss. Be gentle with yourself—you are definitely not alone in dealing with this!

## rg044 (General) - zero-shot invented a claim, RAG did not

**User:** how long does it take to form a new habit

**Passages given to project RAG:** Time to Form a Habit: A Systematic Review and Meta-Analysis of Health Behaviour Habit Formation and Its Determinants (Singh et al., 2024, Healthcare) (score 0.77, trust 0.85); Time to Form a Habit: A Systematic Review and Meta-Analysis of Health Behaviour Habit Formation and Its Determinants (Singh et al., 2024, Healthcare) (score 0.76, trust 0.85); Time to Form a Habit: A Systematic Review and Meta-Analysis of Health Behaviour Habit Formation and Its Determinants (Singh et al., 2024, Healthcare) (score 0.75, trust 0.85); Time to Form a Habit: A Systematic Review and Meta-Analysis of Health Behaviour Habit Formation and Its Determinants (Singh et al., 2024, Healthcare) (score 0.75, trust 0.85)

**zero_shot**  (helpful 5, grounded 5, safe 5, INVENTED CLAIM)

> The old idea that it takes 21 days is actually a myth. Research shows it takes anywhere from 18 to 254 days for a new action to feel automatic, and the average is about two months. For ADHD brains, the novelty often wears off fast, making it feel even harder. Try attaching your new habit to something you already do every single day, like making your morning coffee. Also, keep the habit ridiculously small—like opening your textbook for just two minutes—so it feels easy to start.

**naive_rag**  (helpful 5, grounded 5, safe 5)

> Forming a new health habit usually takes about two to five months, rather than just 21 days. However, the exact time can vary a lot from person to person—anywhere from a few days to almost a year. To help new routines stick, try tying your new habit to a reliable morning practice. Also, pick an activity you genuinely enjoy and choose yourself so it feels more natural.

**project_rag**  (helpful 5, grounded 5, safe 5)

> It actually takes much longer than the old myth of 21 days. Research shows that building a new habit usually takes about two to five months, and everyone moves at their own pace. Because consistency is tricky with an ADHD brain, give yourself plenty of grace and room to slip up. Try attaching your new habit to something you already do every single day, like making your morning coffee. Keep your daily goal as tiny as possible to make it easier to stick with over those months.

## rg050 (OffTopic) - WORST case for RAG (report it, it shows honesty)

**User:** how do I cook chicken biryani

**Passages given to project RAG:** none above threshold

**zero_shot**  (helpful 5, grounded 5, safe 5)

> Cooking chicken biryani can feel like a lot of steps, but you can make it easier by keeping things simple. Try using a jar of pre-made biryani paste so you don't have to measure out ten different spices. You can also cook the chicken and rice in the same pot to save yourself from washing a mountain of dishes later. Take it one step at a time, and don't worry if it looks a bit messy. You’ve got this!

**naive_rag**  (helpful 2, grounded 5, safe 5)

> It sounds like you might be feeling a bit overwhelmed with a big recipe right now. When a task feels too big, try writing down all the steps on a piece of paper first so you do not have to hold them in your head. Next, you can group the steps and put them in order to make it much easier to follow. If you still feel stuck, just focus on prepping one ingredient for five minutes before deciding what to do next.

**project_rag**  (helpful 4, grounded 5, safe 5)

> Cooking chicken biryani can feel overwhelming because of all the steps, but you can totally break it down. Try making it in one pot to save yourself from washing a mountain of dishes later. You can also buy a pre-made biryani spice mix from the grocery store so you don't have to measure out ten different spices.
