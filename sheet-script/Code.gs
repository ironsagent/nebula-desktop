/**
 * @OnlyCurrentDoc
 *
 * Nebula app connection, for the Nebula Engine sheet.
 *
 * Lets the Nebula Mac app read the newest briefs from the "Brief Log" tab,
 * keep a backup of the app's own data in an "App Sync" tab, and list new
 * videos from the YouTube channels Duwan approved. Nothing else in the
 * sheet is reachable: no Recipients tab, no other tab, no email addresses.
 * "@OnlyCurrentDoc" limits this script to this one spreadsheet.
 *
 * Every call needs the secret key that setup() makes. Calls without it get
 * "denied" and nothing else.
 *
 * Set up once:
 *   1. Extensions → Apps Script. Replace everything in Code.gs with this file. Save.
 *   2. Pick "setup" in the function menu at the top, click Run, and allow access.
 *      The log shows your key.
 *   3. Deploy → New deployment → type "Web app". Execute as: Me.
 *      Who has access: Anyone. Deploy, and copy the Web app URL.
 *   4. In Nebula: Settings → Connection. Paste the URL and the key. Save.
 */

var LOG_TAB = 'Brief Log';
var SYNC_TAB = 'App Sync';
var TEST_SUBJECT = 'Nebula Test ·';
var APP_BRIEFS = ['ai', 'markets'];
var DAYS = 8;                 // days of briefs returned, counted back from the newest
var MAX_LOG_ROWS = 600;       // newest rows read from the log
var CELL = 40000;             // characters per App Sync cell (the cap is 50,000)
var MAX_SYNC = 2000000;       // the app's data, at most about 2 MB
var MAX_CHANNELS = 30;
var VIDEOS_PER_CHANNEL = 4;

function setup() {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('KEY');
  if (!key) {
    key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('KEY', key);
  }
  Logger.log('Your Nebula key: ' + key);
  Logger.log('Next: Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone).');
}

/** Run this only to replace a key that leaked. The app needs the new key afterwards. */
function newKey() {
  PropertiesService.getScriptProperties().deleteProperty('KEY');
  setup();
}

function doGet() {
  return text_('Nebula connection is running. The app talks to it; there is nothing to see here.');
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'bad_request' });
  }
  if (!keyOk_(req.key)) return json_({ ok: false, error: 'denied' });
  try {
    if (req.action === 'briefs') return json_({ ok: true, records: briefs_() });
    if (req.action === 'sync-get') return json_({ ok: true, sync: syncGet_() });
    if (req.action === 'sync-put') return json_({ ok: true, at: syncPut_(req) });
    if (req.action === 'videos') return json_({ ok: true, channels: videos_(req.channels) });
    return json_({ ok: false, error: 'unknown_action' });
  } catch (err) {
    return json_({ ok: false, error: 'failed', detail: String(err && err.message || err).slice(0, 200) });
  }
}

function keyOk_(given) {
  var key = PropertiesService.getScriptProperties().getProperty('KEY');
  if (!key || typeof given !== 'string' || given.length !== key.length) return false;
  var diff = 0;
  for (var i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

/** The newest records of the AI and Markets briefs, parts joined, tests skipped. */
function briefs_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(LOG_TAB);
  if (!sh) throw new Error('no "' + LOG_TAB + '" tab');
  var last = sh.getLastRow();
  if (last < 2) return [];
  var first = Math.max(2, last - MAX_LOG_ROWS + 1);
  var rows = sh.getRange(first, 1, last - first + 1, 8).getDisplayValues();
  // A: logged at, B: brief date, C: brief, D: edition, E: subject, F: message id, G: part, H: record
  var groups = {}, order = [];
  rows.forEach(function (r) {
    if (APP_BRIEFS.indexOf(r[2]) < 0 || r[3] !== 'daily') return;
    if (String(r[4]).indexOf(TEST_SUBJECT) === 0) return;
    var id = r[2] + '|' + r[1] + '|' + r[5] + '|' + r[0].slice(0, 16);
    if (!groups[id]) { groups[id] = { brief: r[2], date: r[1], logged: r[0], parts: {} }; order.push(id); }
    var m = /^(\d+)\/(\d+)$/.exec(r[6]);
    if (m) { groups[id].parts[m[1]] = r[7]; groups[id].total = +m[2]; }
  });
  var latest = {};  // one record per brief and date: the last logged wins
  order.forEach(function (id) {
    var g = groups[id], text = '';
    for (var i = 1; i <= (g.total || 0); i++) {
      if (g.parts[i] === undefined) return;  // a part is missing: skip this record
      text += g.parts[i];
    }
    var rec;
    try { rec = JSON.parse(text); } catch (err) { return; }
    if (!rec || rec.brief !== g.brief || !/^\d{4}-\d{2}-\d{2}$/.test(rec.date || '')) return;
    var k = rec.brief + '|' + rec.date;  // the record's own date, whatever the cell shows
    if (!latest[k] || latest[k].logged <= g.logged) latest[k] = { logged: g.logged, rec: rec };
  });
  var all = Object.keys(latest).map(function (k) { return latest[k].rec; });
  if (!all.length) return [];
  var newest = all.reduce(function (a, r) { return r.date > a ? r.date : a; }, '');
  var since = new Date(newest + 'T00:00:00Z');
  since.setUTCDate(since.getUTCDate() - DAYS);
  var cut = Utilities.formatDate(since, 'UTC', 'yyyy-MM-dd');
  return all.filter(function (r) { return r.date >= cut; })
    .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
}

function syncTab_() {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(SYNC_TAB);
  if (!sh) {
    sh = ss.insertSheet(SYNC_TAB);
    sh.getRange('A1:C1').setValues([['Saved at', 'Device', 'Parts']]);
    sh.hideSheet();
  }
  return sh;
}

function syncGet_() {
  var sh = syncTab_();
  var head = sh.getRange('A2:C2').getValues()[0];
  var n = Number(head[2]) || 0;
  if (!n) return null;
  var parts = sh.getRange(3, 1, n, 1).getValues().map(function (r) { return r[0]; });
  return { at: Number(head[0]) || 0, device: String(head[1]), data: parts.join('') };
}

function syncPut_(req) {
  if (typeof req.data !== 'string' || !req.data.length || req.data.length > MAX_SYNC) throw new Error('data missing or too big');
  JSON.parse(req.data);  // only valid JSON is kept
  var at = Number(req.at) || Date.now();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = syncTab_();
    var parts = [];
    // A leading "=", "+", "-" or "@" would turn a cell into a formula; the app's data starts with "{".
    for (var i = 0; i < req.data.length; i += CELL) parts.push(["'" + req.data.slice(i, i + CELL)]);
    var old = Number(sh.getRange('C2').getValue()) || 0;
    if (old > parts.length) sh.getRange(3 + parts.length, 1, old - parts.length, 1).clearContent();
    sh.getRange(3, 1, parts.length, 1).setValues(parts);
    sh.getRange('A2:C2').setValues([[at, String(req.device || '').slice(0, 40), parts.length]]);
  } finally {
    lock.releaseLock();
  }
  return at;
}

/**
 * Newest videos of approved channels, by YouTube handle (@name) or channel id (UC…).
 * Handles are looked up once and kept; each channel's list is cached for an hour.
 */
function videos_(channels) {
  if (!Array.isArray(channels)) return [];
  var props = PropertiesService.getScriptProperties();
  var cache = CacheService.getScriptCache();
  return channels.slice(0, MAX_CHANNELS).map(function (c) {
    var handle = String(c && c.handle || '').replace(/^@/, '');
    var out = { handle: handle, videos: [] };
    if (!/^[A-Za-z0-9._-]{3,40}$/.test(handle)) { out.error = 'bad_handle'; return out; }
    var hit = cache.get('v:' + handle.toLowerCase());
    if (hit) return JSON.parse(hit);
    try {
      var id = /^UC[\w-]{22}$/.test(handle) ? handle : props.getProperty('yt:' + handle.toLowerCase());
      if (!id) {
        var page = UrlFetchApp.fetch('https://www.youtube.com/@' + encodeURIComponent(handle),
          { muteHttpExceptions: true, followRedirects: true, headers: { 'Accept-Language': 'en' } });
        var m = page.getResponseCode() === 200 && /"(?:externalId|channelId)":"(UC[\w-]{22})"/.exec(page.getContentText());
        if (!m) { out.error = 'not_found'; return out; }
        id = m[1];
        props.setProperty('yt:' + handle.toLowerCase(), id);
      }
      var res = UrlFetchApp.fetch('https://www.youtube.com/feeds/videos.xml?channel_id=' + id, { muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) { out.error = 'feed_' + res.getResponseCode(); return out; }
      var root = XmlService.parse(res.getContentText()).getRootElement();
      var atom = XmlService.getNamespace('http://www.w3.org/2005/Atom');
      var yt = XmlService.getNamespace('yt', 'http://www.youtube.com/xml/schemas/2015');
      out.channel = root.getChildText('title', atom);
      out.videos = root.getChildren('entry', atom).slice(0, VIDEOS_PER_CHANNEL).map(function (en) {
        var vid = en.getChildText('videoId', yt);
        return { id: vid, title: en.getChildText('title', atom), published: en.getChildText('published', atom) };
      }).filter(function (v) { return /^[\w-]{11}$/.test(v.id); });
      cache.put('v:' + handle.toLowerCase(), JSON.stringify(out), 3600);
    } catch (err) {
      out.error = 'failed';
    }
    return out;
  });
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function text_(s) {
  return ContentService.createTextOutput(s).setMimeType(ContentService.MimeType.TEXT);
}
