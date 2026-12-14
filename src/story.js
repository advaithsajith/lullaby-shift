// The five nights as walks. Beats come from the story bible; most texting is cut to the lines that matter.
const EP = ['', 'The Case of the Ringing Room', 'The Case of the Dry Room', "The Case of the Porter's Keys", 'The Case of the Ink Trail'];
const at = (p, dx = 0, dz = 0) => ({ get x() { return p.x + dx; }, get z() { return p.z + dz; }, get y() { return p.y || 0; } });

function details(api, n) {           // things you can find if you wander; nothing tells you to
  const { world: w } = api, pl = w.places;
  if (pl.dayroom) api.interact(at(pl.dayroom, 0, -1), 'Look at the television', () => { if (n <= 3) { api.G.flags.inkwell = true; api.done('inkwell'); } return api.card(n <= 3 ? 'Inspector Inkwell' : 'Static', n <= 3 ? `Through the static, tonight's episode: <b>${EP[n]}</b>.<br><br>The octopus in the deerstalker looks straight out of the screen. One big eye, always open.<br><br><i>“Eyes open. Arms out.”</i>` : 'Only static. Under the hiss, very faintly: <i>“When it’s dark, follow the ink.”</i>'); }, { once: false });
  if (pl.dayroom) api.interact(at(pl.dayroom, 2.5, 0), "Look at the children's drawings", () => api.card('The drawing wall', "Six suns, two houses, a dog.<br><br>The seventh is Ellie's: Inspector Inkwell hides inside a cloud of his own ink while a shadow shaped like a man fills the last panel.<br><br>Somebody gave it a gold star."), { once: false });
  if (pl.station) api.interact(at(pl.station, -1.6, 0), 'Look at the whiteboard', () => api.card('Ward C · Beds', ['room9', 'room10', 'room11'].map(r => api.mech && api.mech.isLost(r) ? `<span style="opacity:.3;text-decoration:line-through">Bed ${r.slice(4)}</span>` : 'Bed ' + r.slice(4)).join(', ') + '.' + (api.mech && api.mech.lostList().length ? '<br><br>Somebody has wiped the names off the beds you didn’t reach. You can’t read what was there.' : '') + '<br><br>Bed 12 has been wiped clean, but the marker left a ghost: <span style="opacity:.35">E. Pell</span>.'), { once: false });
  if (pl.station && n <= 3) (async () => { const tok = api.G.tok; while (tok === api.G.tok) { await api.wait(6); if (tok !== api.G.tok) return; if (api.G.battery < 35 && !api.G.chase) { api.task('charge', 'battery low. charger at the station', 'station'); return; } } })();
  if (pl.station && n <= 3) api.interact(at(pl.station, 1.6, 0), 'Charge the phone', () => { api.G.battery = Math.min(100, api.G.battery + 15); api.done('charge'); api.sub('Battery up. Somewhere a bell rang while you stood here.'); }, { hold: 4, once: false });
}

export const NIGHTS = {
  async 1(api) {
    const { G, msg, choose, wait, sub, interact, bell, world: w } = api, pl = w.places;
    details(api, 1);
    api.raise(true);
    await msg('rota', ['You are scheduled: Ward C, Nights, 00:00–06:00. Please confirm.'], { gap: .4 });
    await choose('rota', [{ label: 'Confirm' }]);
    await msg('rota', ['Shift confirmed. Thank you for your continued service, M. Okafor.'], { gap: .5 });
    await wait(1.5); api.raise(false);
    sub(["The nurses' station. The lights hum. Small vines have reached the skirting boards."]);
    api.task('note', 'read the sticky note on the monitor', 'station'); api.task('drawer', 'check the station drawer', 'station', { silent: true });
    interact(at(pl.station, 0, -1.2), 'Read the sticky note', () => { api.done('note'); api.task('bells', 'when a bell rings, go. the phone pages the room', null, { silent: true }); return api.card('In your own handwriting', "<i>bells → GO.<br>torch → battery.<br>don't let the porter catch you sitting.<br>frogs go quiet → he's close. hold your breath.</i>"); }, { once: false });
    interact(at(pl.station, .8, -1.2), 'Open the drawer', () => { G.flags.shears = true; api.done('drawer'); sub('Your trauma shears. Your name on a strip of tape on the handle. You take them. They do nothing, for now.'); });

    await wait(14); api.clock(5);
    const r9 = await bell('room9', 45);
    if (r9) { api.done('bells'); sub('An empty bed, made with hospital corners. A paper cup on the side table.'); api.task('cup', 'Room 9: the paper cup', 'room9'); }
    else sub(['“…never mind.”'], 'A child, far away: ');
    { interact('room9', 'Pick up the paper cup', () => { G.flags.inkwell = true; G.flags.cup = true; api.done('cup'); api.done('inkwell'); return api.card('Folded in a paper cup', 'An octopus wearing a deerstalker hat, in thick black marker. One big eye, wide open.<br><br>On the hat, very faintly, in a child’s capitals: <b>INKWELL</b>.'); }); }

    await wait(10); api.clock(12);
    const hp = w.places.hale1 || at(pl.station, 0, 4.5);
    await api.hale(hp, ['“There she is. Ward C’s finest. I put two sugars in. You look like you need three.”', '“Quiet one tonight. They’re all asleep, the little ones. All of them.”'], { torchLine: '“Bit bright, love. My eyes aren’t what they were.”' });
    interact(at(pl.station, -.6, -1.2), 'Pick up the tea', () => sub('Stone cold. A thin skin of pond water on top.'));

    await wait(16); api.clock(20);
    const ph = await api.photo(2.8); api.fear(.25);
    await msg('unknown', [{ img: ph }, 'You still wear your hair up for nights.']);
    await choose('unknown', [{ label: 'Who is this?', fx: () => G.flags.stalker++ }, { label: 'Ignore it', silent: true }]);
    api.raise(false);

    await wait(12); api.clock(28);
    const r12 = await bell('room12', 34, { fast: true });
    if (r12) { G.flags.bells++; sub('Room 12 is dark and overgrown. Vines across the window, the mattress soaked through.');
      api.task('band', 'Room 12: something on the pillow', 'room12');
      await interact(at(pl.room12, 0, .6), 'Pick up the wristband', () => { G.flags.band = true; api.done('band'); return sub('PELL, ELLIE. DOB withheld. WARD C.'); }); }
    else { api.A.playAt('drag', pl.room12.x, pl.room12.z); sub('The bell stops. Something wet drags itself along the gallery.'); api.fear(.3); await wait(8); }
    await msg('ellie', ['hi', 'is this nurse night owl', ...(r12 ? [] : ['you didnt come again lol'])]);
    await choose('ellie', [
      { label: 'Ellie? Ellie Pell?', fx: () => api.trust(1), reply: ['yeah duh', 'who else rings room 12 at 3am. well. its not 3am. its whenever it is here'] },
      { label: "Who is this? This isn't funny.", deny: 1, fx: () => api.trust(-1), reply: ['wow ok', 'its funny a little bit'] }]);
    await msg('ellie', G.flags.band ? ['you found my wristband', 'they make you wear it so they can count you', 'i dont like being counted'] : ['theres a wristband on my pillow', 'they make you wear it so they can count you', 'i dont like being counted']);
    await wait(6);
    await msg('ellie', ['whats the octopus detectives name', 'test question. so i know its really you']);
    const named = { label: 'Inspector Inkwell.', fx: () => api.trust(1), reply: ['ok youre real', 'nobody else ever remembered'] };
    const opts = [{ label: "I don't remember.", deny: 1, reply: ['you used to'] }, { label: "This isn't real.", deny: 1, fx: () => api.trust(-1), reply: ['rude'] }];
    if (G.flags.inkwell) opts.unshift(named); else opts.unshift({ label: 'Give me a minute.', minute: true, reply: ['ok. no cheating', 'its written on his hat. on the drawing in room 9', 'or the tv in the day room. thats cheating though'] });
    const i1 = await choose('ellie', opts);
    if (opts[i1].minute) { api.raise(false); api.task('inkwell', "find the octopus detective's name", G.flags.cup || !r9 ? 'dayroom' : 'room9');
      for (let k = 0; k < 120 && !G.flags.inkwell; k++) await wait(1);
      api.done('inkwell'); await msg('ellie', G.flags.inkwell ? ['well'] : ['times up', 'well']);
      await choose('ellie', G.flags.inkwell ? [named, opts[1]] : [opts[1], opts[2]]); }
    api.raise(false);

    await wait(8); api.clock(38); api.flicker(2.5);
    sub('The lights flicker one after another, toward the stairwell. Its door is chained shut.');
    await wait(14); api.clock(90);
    await api.edge('the lizards click when hales close. listen for them');
    await wait(18); api.clock(130);
    const t1 = await api.triage(['room10', 'room11'], 40); const r10 = t1 === 'room10'; if (t1 === 'room11') sub('Room 11. A drip stand, still swinging. The bed is warm and nobody is in it.'); if (r10) { sub('A toy rabbit sits on the bed, facing the door.'); await wait(4);
      await msg('ellie', ['room 10 was danny', 'he had that rabbit since he was a baby. it smelled like toast', 'he went home. people do go home from here', 'just not everybody']); api.raise(false); }

    await wait(14); api.clock(180);
    await api.hush(7); api.A.playAt('gecko', api.P.x + 4, api.P.z); await wait(2);
    sub('A tea trolley squeaks somewhere behind you. Then stops.'); api.A.playAt('drag', api.P.x + Math.sin(api.P.yaw) * 8, api.P.z + Math.cos(api.P.yaw) * 8); await wait(4);
    const behind = { x: api.P.x + Math.sin(api.P.yaw) * 6, z: api.P.z + Math.cos(api.P.yaw) * 6 };
    await api.hale(behind, ['“Three o’clock. Always the worst hour on a ward. That’s when they ring for you, isn’t it?”', '“You can’t get to all of them. Nobody blames you, love.”', '“Nobody blames anybody.”']);

    api.hunt(true, { speed: .95, lines: ['“Sit down, love. You look done in.”', '“There. Isn’t that better. Nobody’s ringing.”', '“You can’t get to all of them.”'] });
    api.task('porter', "keep walking. don't let him catch you sitting", null, { silent: true });
    await msg('ellie', G.flags.trust >= 1 ? ['hes walking behind you now', 'he does that. he walks where you walked', 'if the frogs go quiet hold your breath. he finds you by listening'] : ['hes behind you']); api.raise(false);
    await wait(30); api.clock(220); api.freeze(10); api.flicker(.5);
    sub(['03:40.', 'A bell rings from Room 12. Just once, like it did that night.'], '', 3); api.fear(.4);
    const r1240 = await bell('room12', 50, { quiet: true });
    if (r1240) { G.flags.bells++; sub(['Nobody. The wristband on the pillow is warm.']); }
    else sub(['The bell stops. You heard it. You know you heard it.']);
    await wait(6); api.lockBehind(); await wait(1.5);
    sub(['Down the gallery, something starts to run.', 'Get somewhere with the lights on.'], '', 2.5);
    api.task('lit', 'get to a room with the lights on', api.nearestSafe());
    await api.chase({ speed: 2.0, sec: 30, back: 16 }); api.done('lit');
    await wait(14); api.clock(270);
    const ph2 = await api.photo(1.3);
    await msg('unknown', [{ img: ph2 }, 'I only want to know where you put her.']);
    await wait(25); api.hunt(false); api.done('porter');
    await wait(10); api.clock(350);
    await msg('ellie', ['its nearly morning', 'will you come back tomorrow', 'you can say no. everyone says no eventually']);
    await choose('ellie', [{ label: "I'll be here.", fx: () => api.trust(1), reply: ['k. dont be late. i\'ll know'] }, { label: "I don't know.", reply: ['thats an honest one at least'] }]);
    await wait(3); api.clock(359); api.page('Shift complete. Next shift: Tonight, 00:00. Ward C.'); await sub(['06:00.', 'The rain eases. You sit down on the floor of the gallery, just for a moment.'], '', 3.2);
  }
  ,
  // ------------------------------------------------------------------ NIGHT 2
  async 2(api) {
    const { G, msg, choose, wait, sub, interact, bell, world: w } = api, pl = w.places;
    details(api, 2);
    await wait(3);
    msg('ellie', G.flags.trust >= 1 ? ['you came back', 'ok. ok good'] : ['oh. its you again']);
    api.task('bells', 'answer the bells', null, { silent: true });
    await wait(10); api.clock(5);
    await api.hale(at(pl.station, 0, 4.5), ['“Evening. Bit damp tonight. Roof, probably. Always the roof.”', '“You remember the Pell girl? Room 12? Ate like a bird.”', '“No. That’s not fair. That’s not what it was. Nobody told porters anything.”'], { stage: 2, torchLine: '“Don’t, love. Not tonight.”' });
    await wait(8); api.clock(15);
    await msg('ellie', ['do you want to know the worst bit about here', 'not the food. the food is bad but thats not the worst', 'its that everybody writes things down about you and nobody reads it']);
    await choose('ellie', [
      { label: 'What did they write?', fx: () => api.trust(1), reply: ['all kinds of stuff. what i ate. what i didnt. if i was "engaging"', 'i told them stuff too', 'about dad', 'they wrote that down as well'] },
      { label: 'They were trying to help you.', deny: 1, reply: ['yeah maybe', 'helping is different from listening though'] }]);
    msg('ellie', ['the station printer still works you know', 'it prints whatever it wants. like me']);
    api.raise(false);
    await wait(5); api.clock(20); await api.edge('the sluice is the only dry room. ghosts dont need dry rooms');
    await wait(8); api.clock(24);
    sub('Behind you, the ward printer whirs into life on its own.'); api.task('print', 'the station printer. something printed', 'station');
    interact(at(pl.station, 1, -1.2), 'Take the printout', () => { G.flags.note = true; api.done('print'); (async () => { await wait(5); await msg('ellie', ['thats your writing', 'you did listen. you wrote it all down', 'you just put it in a folder']); api.raise(false); })(); return api.card('A nursing note, water-damaged', '<i>…pt became distressed when asked about father. States “if he comes I won’t be here.” Pt advised father has no access to ward. Pt not reassured…<br><br>…for discussion at MDT…</i><br><br>The signature is nearly gone: <b>M. Ok—</b><br><br>It is your handwriting.'); });
    interact('sluice', 'Look at the tripod', () => { G.flags.tripod = true; api.done('sluice'); (async () => { await wait(6); await msg('ellie', ['that smell', 'dad smokes those']); api.raise(false); })(); return api.card('The sluice', 'A camera tripod, empty. On the floor beside it, a cigarette butt.<br><br>It is <b>dry</b>. Nothing else in this building is dry.<br><br>Ghosts do not smoke.'); });
    await wait(22); api.clock(30);
    const ph = await api.photo(2.4); api.fear(.25);
    await msg('unknown', [{ img: ph }, 'You wrote that. You knew.']);
    await choose('unknown', [{ label: 'What do you want?', fx: () => G.flags.stalker++, reply: ['Where is she.'] }, { label: 'Ignore it', silent: true }]);
    api.raise(false); sub('The photo was taken from inside the sluice room.', '', 2.6); api.task('sluice', 'the sluice. he was standing in there', 'sluice');
    await wait(16); api.clock(70);
    const t2 = await api.triage(['room10', 'room9'], 40); if (t2 === 'room9') sub('Room 9. The paper cup is back on the side table, full of rainwater.'); if (t2 === 'room10') { sub('The rabbit is facing the window now.'); await wait(3); await msg('ellie', ['the rabbit moves when youre not looking', 'thats not me. i dont know who that is']); api.raise(false); }
    await wait(14); api.clock(120);
    await msg('ellie', ['sometimes theres a voice', 'not like a ghost voice. like a thinking voice', 'it says stuff like', { ill: "you don't need anything. you're doing so well. they're jealous." }, 'see its kind of a liar', 'it sounds like a friend but its a liar']);
    await choose('ellie', [
      { label: "It's a liar. You were right.", admit: 1, fx: () => api.trust(1), reply: ['thanks', 'everyone kept arguing with it. you just called it a liar. thats better'] },
      { label: 'Is it talking now?', fx: () => api.trust(1), reply: ['not really. its quiet here', 'i think it needed someone to listen to and theres nobody here to listen'] },
      { label: 'I need to focus on the ward.', deny: 1, fx: () => api.trust(-1), reply: ['k'] }]);
    api.raise(false);
    await wait(14); api.clock(180);
    if (await bell('room12', 34, { fast: true })) { G.flags.bells++; sub('Under the bed, a soaked plushie: an octopus in a deerstalker. The vines on the window have grown into the shape of a hand.'); msg('ellie', ['you got here fast this time']); }
    else msg('ellie', ['its ok. i know its busy']);
    await wait(8); await api.hush(7); api.clock(220);
    api.hunt(true, { speed: 1.0, lines: ['“Three-forty. That’s when it was, you know.”', '“You were in bay four with the little Hassan boy. I saw you. You were doing your best.”', '“You heard it, though. Didn’t you.”', '“Best not to interfere, love.”'] });
    api.freeze(20); api.allBells(3);
    sub(['03:40.', 'Every bell on the ward rings at once. Then nothing.', 'Wet footsteps somewhere behind you. They stop when you stop.'], '', 3);
    api.task('porter', 'keep moving. the day room and the sluice are safe', null, { silent: true });
    await wait(12); api.A.door ? api.A.door('slam', pl.room12.x, pl.room12.z) : api.A.playAt('door', pl.room12.x, pl.room12.z); api.fear(.3);
    await wait(20); api.lockBehind(); await wait(1);
    sub('The footsteps behind you stop stopping.', '', 2.2);
    api.task('lit', 'run. the day room or the sluice', api.nearestSafe());
    await api.chase({ speed: 2.2, sec: 35, back: 15 }); api.done('lit');
    await wait(20); api.clock(300);
    const ph2 = await api.photo(1.6);
    await msg('unknown', [{ img: ph2 }, "I'll wait."]);
    await wait(25); api.hunt(false); api.done('porter'); api.clock(350);
    await msg('ellie', ['i want to show you something tomorrow', 'its downstairs. you have to get through the door though', 'hale has the key']);
    await wait(4); api.clock(359); api.page('Shift complete. Next shift: Tonight, 00:00. Ward C.'); await sub(['06:00.'], '', 2.5);
  },
  // ------------------------------------------------------------------ NIGHT 3
  async 3(api) {
    const { G, msg, choose, wait, sub, interact, bell, world: w } = api, pl = w.places;
    details(api, 3);
    await wait(3);
    await msg('ellie', ['hale has the key on his belt', 'you have to talk to him', 'hes not mean. hes just sad. sad people are scary sometimes']);
    await api.edge('dont take the key off him. let him give it to you');
    api.raise(false); api.clock(10);
    // Hale sits in your chair. Three ways to get the key
    const seat = at(pl.station, 0, .4); const h = api.figure({ coat: 0x26302a, skin: 0x4b5a4e, h: 1.3, wet: true }); h.position.set(seat.x, pl.station.y || 0, seat.z); api.scene.add(h);
    sub('Somebody is sitting in your chair at the nurses’ station.'); api.task('hale', 'Hale has the key. the station', 'station');
    await api.reach('station', 3.5); api.done('hale');
    sub(['“Sit down, love. Go on. Nobody’s watching. Nobody ever was.”'], 'Mr. Hale');
    const choice = ['sit', 'demand', 'run'][await api.ask(['Sit with him', 'Demand the key', 'Run'])];
    if (choice === 'sit') {
      G.flags.haleHeard = true;
      await sub(['“He said he was her dad. He had photos. School plays, birthday cake.”', '“Twenty thousand dollars. I said no. Then I said fine, ten minutes, I’ll walk you up.”', '“And then I went and had my tea. Because it wasn’t my business.”', '“When they asked, I said I didn’t see anyone. The board said that’s fine, Mr. Hale. That’s very helpful.”', '“Everyone was so helpful.”', '“You knew he was dangerous, didn’t you. It was in your notes.”', '“I knew it was wrong. You knew he was dangerous. They knew both and filed it.”', '“So which one of us ate her?”', '“It shows me things too, you know. Every night. The same as it shows you.”', '“But it doesn’t think much of me. It looks at me the way you look at a mop.”', '“You, though. It keeps looking at you.”'], 'Mr. Hale', 4.2);
      sub(['He stands. Water pours from his sleeves. The key is on the desk.', '“Go on, then. Downstairs. She’s been waiting.”']);
    } else if (choice === 'demand') { await sub(['“Take it then. Everyone always takes.”'], 'Mr. Hale'); sub('He throws the key across the floor. You fish it out of a puddle.'); }
    else { G.flags.haleAngry = true; sub('You run. He does not follow. Later you find the key in the sluice, wrapped in a soaked porter’s cap.'); }
    api.scene.remove(h);
    if (choice === 'run') { api.task('cap', 'the key. try the sluice', 'sluice'); await interact('sluice', 'Unwrap the porter’s cap', () => api.done('cap')); }
    G.flags.key = true; api.unlock('stair'); sub('The chain on the stairwell door hangs loose.');
    api.task('locker', 'downstairs. B1, your old locker', 'lockers');
    await wait(8); api.clock(40);
    const ph = await api.photo(2.2);
    await msg('unknown', [{ img: ph }, "You're not well. I can help you, if you tell me where she is."]);
    await choose('unknown', [{ label: 'Who are you?', fx: () => G.flags.stalker++, reply: ['Her father.'] }, { label: 'Leave me alone.', fx: () => G.flags.stalker++, reply: ['I tried that. For five years.'] }, { label: 'Ignore it', silent: true }]);
    api.raise(false);
    interact('lockers', 'Open your old locker', () => { G.flags.report = true; api.done('locker'); return api.card('Your locker', 'Your lanyard. A shift calendar with every 3:40 a.m. circled, for years after you left.<br><br>An incident report you never handed in. Only the first line is filled in:<br><br><i>At approx 03:40 I heard the call bell from Rm 12 and</i>'); }, { dx: -2 });
    interact('lockers', 'Open Hale’s locker', async () => { await api.card("Hale's locker", 'An envelope with <b>$20,000</b> written on it. Empty.<br><br>A photograph: a man holding a little girl at a birthday party. The man’s face has been scratched out.');
      if (G.flags.lockerScare || api.G.chase) return; G.flags.lockerScare = 1; await wait(1.2); api.A.playAt('drip', api.P.x + Math.sin(api.P.yaw), api.P.z + Math.cos(api.P.yaw)); sub('Water drips on the floor behind you.', '', 1.6); await api.behind({ max: 12 }); }, { dx: 2 });
    api.reach('lockers', 3).then(async () => { await wait(4); api.A.playAt('knock', pl.lockers.x + 2, pl.lockers.z); await wait(.6); api.A.playAt('knock', pl.lockers.x + 2, pl.lockers.z); api.fear(.3); sub('One of the lockers knocks from the inside. Twice.'); });
    interact('lodge', 'Look at the mugs', () => api.card("The porters' lodge", 'A kettle and two mugs. One has an <b>M</b> on it in marker.<br><br>He made your tea every night for ten years.<br><br>Beside the radio, an unopened letter from the hospital board, thanking Mr. Hale for his “cooperation with the review.”'), { once: false });
    await wait(25); if (api.ball && !G.chase) await api.ball(); await wait(20); api.clock(150);
    if (G.flags.report) { await msg('ellie', ['you found your locker', 'you started writing it', 'why did you stop']);
      await choose('ellie', [{ label: 'I was scared.', admit: 1, fx: () => api.trust(1), reply: ['of what', 'me too. thats ok'] }, { label: "I don't remember.", deny: 1, fx: () => api.trust(-1), reply: ['yes you do'] }, { label: 'There was nothing to report.', deny: 2, fx: () => api.trust(-2), reply: ['there was me'] }]); api.raise(false); }
    else await msg('ellie', ['theres a locker downstairs with your name on it', 'just saying']);
    if (G.flags.haleHeard) await msg('ellie', ['you sat with him', 'nobody sits with porters. they just say thanks and walk past']);
    await wait(14); api.clock(180);
    if (api.scenes) await api.scenes.nurse();   // Nurse Adaeze
    const t3 = await api.triage(['room12', 'room9', 'room10'], 45, { fast: true });
    if (t3 === 'room12') { G.flags.bells++; sub('A dome of leaves. In the middle, a child-sized hollow, as if someone just got up.'); msg('ellie', ['almost']); }
    else if (t3) { sub('Nobody. Far down the gallery, Room 12 has stopped ringing.'); msg('ellie', ['you went to someone else', 'thats what you did last time too']); }
    else msg('ellie', ['its ok. its far']);
    await wait(4); await api.hush(7); api.clock(220);
    api.hunt(true, { speed: 1.25, lines: ['“Sit down, love.”', '“Nobody blames anybody.”', '“There. Quiet now.”'] });
    api.freeze(30); api.crack(true); api.A.sting('thump');
    sub(['03:40.', 'The clock stops. A crack runs across the top of your phone screen.', 'Something moves on all fours at the far end of the gallery.'], '', 3);
    api.task('porter', 'only the day room is safe now', 'dayroom', { quiet: true });
    await wait(25); api.lockBehind(); await wait(1.2);
    api.task('lit', 'the day room. run', 'dayroom');
    await api.chase({ speed: 2.4, sec: 40, back: 14, lines: ['“Sit down, love.”', '“There. Quiet now.”'] }); api.done('lit'); api.done('porter');
    await wait(30); api.clock(300); api.hunt(false);
    await msg('ellie', ['tomorrow is the hard one', 'i have to ask you something and you have to tell the truth', 'promise']);
    await choose('ellie', [{ label: 'I promise.' }, { label: "I'll try.", reply: ['try harder than last time'] }]);
    await wait(3); api.clock(359); api.page('Shift complete. Next shift: Tonight, 00:00. Ward C.'); await sub(['06:00.'], '', 2.5);
  },
  // ------------------------------------------------------------------ NIGHT 4
  async 4(api) {
    const { G, msg, choose, wait, sub, bell, world: w } = api, pl = w.places;
    details(api, 4); api.unlock('stair'); G.flags.key = true;
    await wait(3);
    const ph = await api.photo(3);
    await msg('unknown', [{ img: ph }, "I'm outside. I'm coming in tonight."]);
    await wait(3);
    await msg('ellie', ['hes here isnt he', 'dad', 'i can always tell. the air goes tight']);
    await choose('ellie', [{ label: "I won't let him near you.", fx: () => api.trust(1), reply: ['you said that last time', 'no. that was someone else. everyone said that'] }, { label: "He can't hurt you now.", reply: ['he can hurt you though'] }]);
    api.raise(false); api.clock(12);
    api.hunt(true, { speed: 1.3, lines: ['“Sit down, love.”', '“You look done in.”', '“Nobody’s ringing. Listen.”'] });
    api.task('torch', 'if he comes, keep the torch on him. he stops in the light', null, { silent: true });
    api.task('ellie4', 'stay on your feet. wait for her question', null, { silent: true });
    sub('The lights are out. Only the fungus on the ceiling glows. Something is already walking behind you.'); api.flicker(3);
    api.reach('dayroom', 3).then(async () => { if (G.flags.dayTrap || G.chase) return; G.flags.dayTrap = 1; await wait(2); api.lockAround('dayroom', 9); sub('Every door in the day room clicks shut. From the outside.', '', 2.6); await wait(5); api.flicker(1); await api.behind({ max: 14 }); await wait(2); api.releaseLocks(); sub('The doors give. Nowhere is yours tonight.'); });
    await wait(30); api.clock(60);
    await api.edge('the beetles light up when hes coming. and inkwell says when its dark follow the ink');
    await wait(12); api.clock(75);
    const phb = await api.photo(2.8);
    await msg('unknown', [{ img: phb }, 'Same way as before.']); sub('The loading bay. Propped open with a fire extinguisher.', '', 2.6);
    await msg('ellie', ['dont look at the doors', 'hes counting on you looking at the doors']); api.raise(false);
    await wait(13); api.clock(120);
    const ph2 = await api.photo(2);
    await msg('unknown', [{ img: ph2 }, "Tell me where she is and I'll go."]);
    await choose('unknown', [
      { label: "She's downstairs.", fx: () => { G.flags.stalker += 2; G.flags.told = true; } },
      { label: "I don't know.", deny: 1, fx: () => G.flags.stalker++, reply: ["You're lying. You always knew."] },
      { label: 'Ignore it', silent: true }]);
    api.raise(false);
    await wait(15); api.clock(150);
    if (api.A.door) api.A.door('rattle', pl.station.x, pl.station.z + 20); else api.A.playAt('door', pl.station.x, pl.station.z + 20); api.flicker(1.2); sub('The ward doors rattle, hard. Then silence. He does not come in.');
    await wait(20); api.clock(180);
    api.hunt(false); api.raise(true);
    if (G.flags.told) { await msg('ellie', ['you told him', 'why would you tell him']); await choose('ellie', [{ label: "I'm sorry.", fx: () => api.trust(-1) }]); }
    await msg('ellie', ['ok here it is', 'that night. 3:40', 'i rang and rang', 'did you hear it'], { gap: 2.2 });
    await choose('ellie', [
      { label: "Yes. I heard it. I didn't come.", admit: 'all', fx: () => { G.flags.confessed = true; api.trust(2); }, reply: ['…', 'ok', 'thank you for saying', 'everybody else said they didnt hear anything', 'its so much worse when nobody heard anything', 'because then it was just me. ringing in an empty building'] },
      { label: "No. I didn't hear anything.", deny: 3, fx: () => { api.trust(-2); G.flags.lied = true; }, reply: ['ok', 'thats what everyone says'] },
      { label: "I was with another patient. I couldn't.", deny: 1, reply: ['i know you were', 'thats not what i asked though'] }]);
    api.raise(false); api.done('ellie4');
    if (G.flags.lied) { api.flicker(3); api.allBells(8); }
    G.t = 219; await sub('03:39.', '', 2.2); api.A.sting('silence'); await wait(.2);
    sub(['03:41.', 'You never saw 03:40. The minute is just not there.'], '', 2.8);
    await wait(3);
    api.hunt(true, { speed: 1.35 }); api.clock(240);
    if (await bell('room12', 40, { fast: true })) { G.flags.bells++; sub('The room is gone. The door opens onto stairs going down into dark water.'); api.A.lullaby && api.A.lullaby(); msg('ellie', ['tomorrow, come all the way down']); }
    else msg('ellie', ['you still have tomorrow']);
    await wait(40); api.clock(330);
    api.hunt(false); await api.hush(8);
    const ph3 = await api.photo(2.4, true); api.A.sting('shock');
    await msg('unknown', [{ img: ph3 }, 'Found the stairs.']);
    api.hunt(true, { speed: 1.4 });
    await wait(4); const c1 = await api.chase({ speed: 2.5, sec: 30, back: 12 });
    await wait(5); api.lockBehind(); api.flicker(2);
    if (c1 !== 'caught') { sub('Another door shuts. He is not done.', '', 2); await api.chase({ speed: 2.6, sec: 26, back: 18 }); }
    else { sub('Another door shuts. Somewhere behind it, he is laughing, very softly.', '', 2.4); await wait(10); }
    api.clock(356); api.hunt(false);
    api.done('torch');
    api.phoneDies(); await sub(['The phone dies in your hand.', 'In the dark, very close, someone is breathing that isn’t you.'], '', 3.2);
    await wait(1.5); api.A.sting('buzz');
    await sub(['“Night Owl? Come quick tomorrow, ok?”'], 'From the dead phone, very quietly', 4.2);
  },
  // ------------------------------------------------------------------ NIGHT 5: the greenhouse. No more bells but one.
  async 5(api) {
    const { G, P, msg, wait, sub, interact, world: w } = api, pl = w.places;
    G.battery = 23; G.noClock = false; api.setRoom12(true); api.raise(true);
    await msg('ellie', ['you came', 'im under the pool. the crawlspace. i hid when dad came', 'i couldnt get the hatch back open after. it was so heavy', 'i rang and rang but the bell doesnt go anywhere down here'], { gap: 2 });
    await wait(2); api.raise(false);
    sub('The stairs had no floor number. Below, a corridor of white tile runs on and on.');
    api.task('down', 'find her. under the pool', null, { silent: true });
    msg('ellie', G.flags.trust >= 1 ? ['the hatch wont open while its watching you', 'and when everything goes quiet. dont move'] : ['you can figure it out']);
    // the looping corridor: it lets you through after it has shown you it can keep you
    (async () => { let said = 0; while (said < 2) { await wait(.5); if (w.loops >= 1 && !said) { said = 1; sub('You have been here before. The same tiles. The same light.'); } if (w.loops >= 2 && said === 1) { said = 2; w.unlock && w.unlock('ink'); sub('Ink on the wall. A wobbly arrow, drawn by a child, pointing at a door that wasn’t there.'); api.task('ink', 'follow the ink', w.places.inkdoor ? 'inkdoor' : null); } } })();
    await api.reach('pool', 9); api.done('down'); api.done('ink');
    api.A.ambience && api.A.ambience('pool', 5);
    sub('The Long Pool. Water to the waist. Rain through the broken glass roof. White flowers everywhere.');
    await wait(3);
    await sub(G.flags.haleHeard ? ['“You listened to me. Nobody listened to me. So I’ll tell you one more thing.”', '“It doesn’t want her. It never wanted her. It wants you to keep not knowing.”', '“Go and get her, love. I can’t. I haven’t got hands any more.”'] : ['“Turn around. Go home. Nobody blames you.”', '“Nobody blames anybody.”'], 'What is left of Mr. Hale', 4);
    if (!G.flags.haleHeard) G.drag = .7;
    api.task('hatch', 'the hatch at the deep end', 'hatch'); msg('ellie', ['im right here', 'the deep end. past the barrier', 'dont stay in the water too long. it gets closer when youre in the water']);
    const ph = await api.photo(1.0);
    await msg('unknown', [{ img: ph }, 'Turn around.']);
    G.grahamIn = G.flags.stalker >= 3;
    if (G.grahamIn) { const gr = api.figure({ coat: 0x3a3f3a, skin: 0x8a7a6a, h: 1.8 }); { const d = pl.door, q = pl.pool || pl.hatch, vx = q.x - d.x, vz = q.z - d.z, L = Math.hypot(vx, vz) || 1; gr.position.set(d.x + vx / L * 2.5, d.y || 0, d.z + vz / L * 2.5); } api.scene.add(gr); G.graham = gr;
      await sub(['“I’ve been looking for five years.”', '“They told me she ran away. Ran away from me. Do you know what that’s like?”', '“You were her nurse. She talked about you. Night Owl. You know where she is.”'], 'A man in a raincoat', 4); }
    if (api.scenes && (G.grahamIn || G.flags.stalker >= 2)) await api.scenes.waterboard();   // Hale and Graham, behind the grate
    // the Fish closes in while you wade; the torch no longer stops it
    let fish = 0, ended = null; const shadow = new api.THREE.Mesh(new api.THREE.SphereGeometry(1, 16, 10), new api.THREE.MeshBasicMaterial({ color: 0x0c1410, transparent: true, opacity: 0 })); shadow.scale.set(.9, .3, 3.2); api.scene.add(shadow);
    const choice = new Promise(res => {
      interact('hatch', 'The hatch', () => res('pool'), { r: 2.4 });
      interact('door', 'Go to the loading door', () => res('door'), { dz: -1.6, r: 2.4 });
      interact('plants', 'Sit down among the flowers', () => res('plants'), { r: 3 });
      const tick = () => { if (ended) return; const inW = w.inWater(P.x, P.z); fish += (inW ? (.6 + P.speed01) / 160 : .25 / 160) * (api.mech ? api.mech.fishMul() : 1); if (w.fish) { w.fish.progress = Math.min(1, fish); shadow.visible = false; } shadow.material.opacity = Math.min(.75, fish * .9); shadow.position.set(P.x + Math.sin(P.yaw) * (6 - fish * 5), (P.fy || 0) - .9, P.z + Math.cos(P.yaw) * (6 - fish * 5)); shadow.rotation.y = P.yaw; api.fear(.004 + (w.fish ? (w.fish.near01 || 0) * .01 : 0)); if (fish >= 1) res('fish'); else setTimeout(tick, 500); };
      tick();
    });
    ended = await choice; api.scene.remove(shadow);
    return api.ending(ended);
  }
};

// ------------------------------------------------------------------ endings (bible §6, routing §6.4)
export async function ending(api, action) {
  const { G, cut: Cut } = api, f = G.flags; G.paused = true; api.raise(false);
  let route;
  if (action === 'fish' || action === 'plants') route = 'overgrown';
  else if (action === 'door') route = 'taken';
  else if (f.confessed && f.trust >= 4 && f.bells >= 3) route = 'found';
  else if (f.stalker >= 3) route = 'taken';
  else route = 'overgrown';
  api.store.set('ending_' + route, true); api.store.set('night', 1);
  if (route === 'found') {
    if (G.grahamIn && !G.flags.grahamBroken) await Cut.cards(['You step between him and the pool.', '“No.”', 'His torch flickers. For the first time, he sees what is in the water. He backs out of the greenhouse.', 'Somewhere outside: sirens.']);
    Cut.clear(); G.paused = false; await api.sub('The hatch. You pull. It is so heavy.'); await api.taps('Pull', 14);
    await Cut.cards(['It will not move.', 'Behind you, the Fish rises out of the pool. The whole of it, for the only time.', 'What is left of Hale’s face is set into its brow, between the eyes.', 'It does not attack. It shows you things.']);
    for (const l of ['Nursing Council of Jamaica: Notice of hearing', 'The Gleaner: NURSE “HEARD BELL” IN MISSING GIRL CASE', 'UNKNOWN: You did this.', 'Registration status: struck off']) { G.threads.rota.push({ text: l }); }
    await Cut.cards(['The inquiry room. Your name in the paper. Your registration struck off. Graham in a courtroom, pointing at you.', { html: '“You see how it ends, love. Everybody sees how it ends. That’s why nobody opens anything.”', d: 5 }]);
    Cut.clear(); G.paused = false; await api.sub('Your trauma shears, from the drawer on Night 1.'); await api.hold('Cut the left eye', 2.5); api.A.sting('thump'); await api.hold('Cut the right eye', 2.5); api.A.sting('thump');
    G.paused = true;
    await Cut.cards([G.gentle ? 'The Fish’s eyes cloud white, and close.' : 'It isn’t dramatic. The Fish doesn’t fight. As the second eye comes away, your own eyes begin to bleed.', { html: '“Oh. I can see. I can finally see.”', d: 5 }, ...(f.haleHeard ? [{ html: '“It’s dark. That’s all right. That’s all right, love.”', d: 4.5 }] : []), ]);
    await Cut.lure('found', { gentle: G.gentle });   // v2 / The Lure: the pull-back, before the hatch opens
    await Cut.cards(['The hatch opens on its own.', 'Inside: darkness. Inspector Inkwell drawn on the wall in marker, one big eye open.<br><br><b>EYES OPEN. ARMS OUT.</b><br><br>And the wristband from Night 1.']);
    await Cut.cards([{ html: 'ellie: you came', cls: 'ellie' }, { html: 'ellie: you actually came', cls: 'ellie' }, { html: 'ellie: hey. youre bleeding', cls: 'ellie' }, { html: 'ellie: pressure. you taught me that remember', cls: 'ellie' }, { html: 'ellie: hold still', cls: 'ellie' }, 'A small, cold hand comes down over your eyes.', { html: 'ellie: thats all i wanted. i wanted someone to come', cls: 'ellie' }, { html: 'ellie: i can stop ringing now', cls: 'ellie' }]);
    api.setRoom12(false);
    await Cut.cards(['Rain. The loading bay outside St. Wren’s. A grey morning, no sun.', 'Your eyes open, and they work.', G.gentle ? 'Nearby lies something in a porter’s jacket. The name badge reads HALE.' : 'A few metres away, in a porter’s jacket, lies a huge dead fish. Eyeless. Rain pooling in its open mouth. The badge reads HALE.', 'ROOM 12: Call cancelled.', 'You run downhill, through the banana walks and the rain, toward the sea.']);
    await Cut.dream(5);
    await Cut.cards(['St. Wren’s was searched in full the following week.', 'The remains of Ellie Pell, 12, were recovered from the hydrotherapy wing.', 'An independent inquiry found that concerns raised by Ellie and recorded by nursing staff were not acted on.', 'Mara Okafor gave evidence. Her statement began:', { html: '<i>“At approximately 03:40 I heard the call bell from Room 12, and I didn’t go. I’m telling you because she was ringing for a reason.”</i>', d: 8 }, { html: '<small>ST. WREN’S ROTA</small>No further shifts. Thank you for coming.', d: 5 }, { html: '<small>ENDING</small>Found', cls: 'title', d: 4 }]);
  } else if (route === 'taken') {
    await Cut.cards(['He steps between you and the pool.', { html: '“You’re going to show me.”', d: 4 }, 'Your phone camera turns on by itself. Your face. His hand on your shoulder behind you.', 'The screen glitches. It is his phone now: his camera roll, hundreds of photos of you.', 'The last one is timestamped now. You, walking out of St. Wren’s with him, toward a car.', { html: 'ellie: night owl?', cls: 'ellie' }, { html: 'ellie: night owl where are you going', cls: 'ellie' }, 'Mara Okafor was reported missing four days later.', 'St. Wren’s was never searched.', 'The call bell in Room 12 is listed as faulty.', { html: '<small>ENDING</small>Taken', cls: 'title', d: 4 }]);
  } else {
    await Cut.cards([action === 'fish' ? 'The water closes around your legs. You stop wading. It is so warm, suddenly.' : action === 'pool' ? 'The hatch will not open. Behind you, something climbs out of the pool.' : 'The plants are warm. You sit down among them.', 'The battery drains. The screen dims. ROOM 12: CALLING blinks, slower and slower.', 'Hale kneels beside you. Grey, almost dry. The old porter.', { html: '“I am sorry for what happens. You are too good for this world, and for the world to come.”', d: 5 }, { html: '“I’m not doing it for the Fish, love. I’m doing it so you don’t have to feel it drain out of you, year on year, the way I did.”', d: 6 }, { html: '“Praescia vita.”', d: 4 }, G.gentle ? '' : 'A nudge at your back, soft as a hand. Grey rain-light through the water, getting further away.', { html: 'ellie: its ok', cls: 'ellie', d: 4 }, { html: 'ellie: i know its busy', cls: 'ellie', d: 6 }, ].filter(Boolean));
    await Cut.lure('overgrown', { gentle: G.gentle });   // v2 / The Lure: what lay beneath
    await Cut.cards(['Plants grew there, thick, dark-leafed things with swollen stems, nurtured not by water but by what lay beneath them.', 'Life had continued, insultingly efficient.', 'St. Wren’s Children’s Hospital is scheduled for demolition next spring.', 'A new rota has been issued.', { html: '<small>ST. WREN’S ROTA</small>You are scheduled: Ward C, Nights. Please confirm.', d: 5 }, { html: '“There she is. Ward C’s finest. I put two sugars in. You look like you need three.”<br><br><small>— the new porter, grey, with a damp collar and her hair up for nights</small>', d: 7 }, { html: '<small>ENDING</small>Overgrown', cls: 'title', d: 4 }].filter(Boolean));
  }
  const lostR = api.mech ? api.mech.lostList() : [];
  if (lostR.length) await Cut.cards([{ html: 'The rooms you never reached: ' + lostR.map(r => api.mech.names[r]).join(', ') + '.<br><br>Somebody was in them. You still can’t remember who.', d: 6 }]);
  await Cut.cards([{ html: 'Thank you for working the shift.<br><br><span style="font-size:15px">Tap to go back to the start.</span>', d: 30 }]);
  location.reload();
  return 'end';
}
