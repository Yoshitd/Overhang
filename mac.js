// Scripts for osascript. What the person typed only ever arrives as an argument, never inside the text of a script.

const applescript = (body) => `on run argv\n${body}\nend run`;

export const APPLE = {
  /** argv: app name. Asks the app to quit; an unsaved document keeps it open. */
  quit: applescript(`  set n to item 1 of argv
  if not (application n is running) then return "not running"
  with timeout of 15 seconds
    tell application n to quit
  end timeout`),
  /** argv: 0 to 100. */
  volume: applescript('  set volume output volume ((item 1 of argv) as integer)'),
  /** argv: dark or light. */
  appearance: applescript('  tell application "System Events" to tell appearance preferences to set dark mode to ((item 1 of argv) is "dark")'),
};

export const JXA = {
  /**
   * Hides every ordinary app except the ones in argv: names, and https or file addresses, which stand for the app that opens them.
   * argv[0] is our own name. With nothing else given, the app in front stays.
   */
  hideOthers: `function run(argv) {
  ObjC.import('AppKit');
  var ws = $.NSWorkspace.sharedWorkspace, keep = argv.slice(1), parent = -1, hidden = 0;
  try { ObjC.bindFunction('getppid', ['int', []]); parent = Number($.getppid()); } catch (e) {}
  function str(x) { return !x || x.isNil() ? '' : String(ObjC.unwrap(x)); }
  var ids = keep.filter(function (k) { return /^(https|file):/.test(k); }).map(function (k) {
    var app = ws.URLForApplicationToOpenURL($.NSURL.URLWithString(k));
    return app.isNil() ? '' : str($.NSBundle.bundleWithURL(app).bundleIdentifier);
  });
  var front = ws.frontmostApplication, apps = ws.runningApplications;
  for (var i = 0; i < Number(apps.count); i++) {
    var a = apps.objectAtIndex(i), name = str(a.localizedName);
    if (Number(a.activationPolicy) !== 0 || Number(a.processIdentifier) === parent || name === argv[0]) continue;
    if (keep.indexOf(name) >= 0 || (str(a.bundleIdentifier) && ids.indexOf(str(a.bundleIdentifier)) >= 0)) continue;
    if (!keep.length && !front.isNil() && Number(a.processIdentifier) === Number(front.processIdentifier)) continue;
    if (a.hide) hidden++;
  }
  return String(hidden);
}`,
  /** Bundle id of the app to give the keyboard back to: the owner of the next ordinary window, when we are in front. argv[0]: our name. */
  behind: `function run(argv) {
  ObjC.import('AppKit'); ObjC.import('CoreGraphics');
  var parent = -1;
  try { ObjC.bindFunction('getppid', ['int', []]); parent = Number($.getppid()); } catch (e) {}
  function str(x) { return !x || x.isNil() ? '' : String(ObjC.unwrap(x)); }
  function mine(a) { return Number(a.processIdentifier) === parent || str(a.localizedName) === argv[0]; }
  var front = $.NSWorkspace.sharedWorkspace.frontmostApplication;
  if (front.isNil() || !mine(front)) return '';
  var list = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(1 | 16, 0))) || [];
  for (var i = 0; i < list.length; i++) {
    if (Number(list[i].kCGWindowLayer) !== 0) continue;
    var a = $.NSRunningApplication.runningApplicationWithProcessIdentifier(list[i].kCGWindowOwnerPID);
    if (!a.isNil() && !mine(a) && Number(a.activationPolicy) === 0) return str(a.bundleIdentifier);
  }
  return '';
}`,
  /**
   * What is playing, in whatever app: one JSON object, or null. It asks MediaRemote, which Control Centre uses too. That is private to Apple, so a new macOS may be without it: then this fails.
   * It only reads. Nothing here starts, stops or skips.
   */
  playing: `function run() {
  ObjC.import('Foundation');
  var R = $.NSBundle.bundleWithPath('/System/Library/PrivateFrameworks/MediaRemote.framework/').load && $.NSClassFromString('MRNowPlayingRequest');
  if (!R || R.isNil()) throw new Error('no MediaRemote');
  var item = R.localNowPlayingItem, path = R.localNowPlayingPlayerPath;
  if (item.isNil()) return 'null';
  function get(name) { return item.nowPlayingInfo.objectForKey('kMRMediaRemoteNowPlayingInfo' + name); }
  function str(x) { return !x || x.isNil() ? '' : String(ObjC.unwrap(x)); }
  function num(x) { return x.isNil() ? null : Number(ObjC.unwrap(x)); }
  var at = get('Timestamp');
  return JSON.stringify({
    app: path.isNil() ? '' : str(path.client.displayName), title: str(get('Title')), artist: str(get('Artist')),
    seconds: num(get('ElapsedTime')), length: num(get('Duration')), rate: num(get('PlaybackRate')),
    playing: !!R.localIsPlaying, at: at.isNil() ? null : Number(at.timeIntervalSince1970) * 1000
  });
}`,
  /** Today's events, one JSON array of {title, start, end, allDay}. Asks Calendar, which macOS lets the person refuse. */
  events: `function run() {
  var from = new Date(); from.setHours(0, 0, 0, 0);
  var to = new Date(from.getTime()); to.setDate(to.getDate() + 1);
  var out = [];
  Application('Calendar').calendars().forEach(function (c) {
    var found = c.events.whose({ _and: [{ startDate: { _lessThan: to } }, { endDate: { _greaterThan: from } }] })();
    found.forEach(function (e) {
      try { out.push({ title: String(e.summary() || ''), start: e.startDate().getTime(), end: e.endDate().getTime(), allDay: !!e.alldayEvent() }); } catch (x) {}
    });
  });
  return JSON.stringify(out.slice(0, 50));
}`,
};
