/* Deadlines voice commands.
 *
 * Turns what you say ("add pset 12 for mat 202 due 11:59 pm thursday to upcoming", "move study for cos to done",
 * "delete it from done") into changes to your lists. The same file runs on the phone page and inside the Mac app
 * (JavaScriptCore), so both understand you exactly the same way. Everything here runs on the device.
 *
 *   DeadlinesVoice.clauses(text)            → the separate commands in what you said
 *   DeadlinesVoice.understand(clause, ctx)  → { actions: [...] } for one command (see the end of the file)
 *   DeadlinesVoice.understandJSON(clause, ctxJSON) → the same, as JSON (for the Mac app)
 */
(function (root) {
  'use strict';

  // ---------- Words ----------

  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const MONTH_SHORT = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTH_LABEL = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WEEKDAY_WORDS = [
    ['sunday', 'sundays', 'sun'], ['monday', 'mondays', 'mon'], ['tuesday', 'tuesdays', 'tues', 'tue'],
    ['wednesday', 'wednesdays', 'weds', 'wed'], ['thursday', 'thursdays', 'thurs', 'thur', 'thu'],
    ['friday', 'fridays', 'fri'], ['saturday', 'saturdays', 'sat'],
  ];
  const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  const WEEKDAY_RE = '(' + WEEKDAY_WORDS.flat().sort((a, b) => b.length - a.length).join('|') + ')';

  const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
  const TEENS = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
  const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
  const ORDINALS = {
    first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10,
    eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
    eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30,
  };
  // "one" is the number 1 only next to words like these ("pset one", "at one", "one pm"); "the orf one" is just "one".
  const ONE_AFTER = new Set(['pset', 'set', 'chapter', 'ch', 'lab', 'hw', 'homework', 'quiz', 'exam', 'test', 'midterm', 'lecture',
    'unit', 'week', 'part', 'number', 'no', 'version', 'project', 'problem', 'essay', 'paper', 'assignment', 'at', 'by', 'around',
    'before', 'until', 'till', 'in', 'module', 'section', 'step', 'phase', 'round', 'reading', 'response', 'precept', 'checkpoint',
    'draft', 'milestone', 'level', 'page', 'question', 'exercise', 'problemset', 'p']);
  const ONE_BEFORE = /^(am|pm|o'clock|oclock|hundred|oh|thirty|fifteen|forty|fifty|twenty|ten|day|days|week|weeks|hour|hours|minute|minutes|month|months|zero|one|two|three|four|five|six|seven|eight|nine)$/;

  // Princeton department codes and how speech recognition tends to write them. "risky" ones are ordinary words
  // too ("cause", "his"), so they only count when a 3-digit number follows or you have a class in that department.
  const DEPARTMENTS = {
    COS: ['cos', 'coss', 'c o s', 'comp sci', 'compsci', 'computer science', 'cs', '!cause', '!cost', '!kos', '!caws', '!kaus'],
    ORF: ['orf', 'orff', 'orph', 'o r f', 'or f', 'operations research', '!orphan'],
    MAT: ['mat', 'math', 'maths', 'm a t', '!matt', '!matte', '!mats'],
    ECO: ['eco', 'econ', 'economics', 'e c o', '!echo', '!ecko'],
    EGR: ['egr', 'e g r', 'engineering'],
    PHY: ['phy', 'physics', 'p h y'],
    CHM: ['chm', 'chem', 'chemistry', 'c h m'],
    MOL: ['mol', 'molbio', 'mol bio', 'molecular biology', '!mole', '!moll'],
    EEB: ['eeb', 'e e b', 'ecology'],
    PSY: ['psy', 'psych', 'psychology', 'p s y', '!sigh', '!psi'],
    POL: ['pol', 'poli', 'poli sci', 'politics', '!poll', '!pole'],
    SPI: ['spi', 'public policy', '!spy'],
    WRI: ['wri', 'writing seminar', 'writing sem', 'writing', '!rye'],
    HIS: ['history', 'hist', '!his'],
    ENG: ['eng', 'english', '!ing'],
    PHI: ['phi', 'philosophy', '!fee', '!fi'],
    REL: ['rel', 'religion'],
    SOC: ['soc', 'sociology', '!sock'],
    ANT: ['anthro', 'anthropology', '!ant'],
    ART: ['art history', '!art'],
    MUS: ['mus', 'music'],
    ECE: ['ece', 'e c e', 'ele', 'electrical engineering'],
    MAE: ['mae', 'm a e', 'mechanical engineering'],
    CEE: ['cee', 'c e e', 'civil engineering'],
    CBE: ['cbe', 'c b e', 'chemical engineering'],
    ARC: ['architecture', '!arc', '!ark'],
    AST: ['ast', 'astro', 'astronomy', 'astrophysics'],
    GEO: ['geo', 'geosciences', 'geology'],
    NEU: ['neu', 'neuro', 'neuroscience'],
    SML: ['sml', 'statistics and machine learning'],
    FRS: ['frs', 'freshman seminar', 'frosh seminar'],
    EAS: ['eas', 'east asian studies'],
    GER: ['ger', 'german'],
    FRE: ['fre', 'french'],
    SPA: ['spanish', '!spa'],
    CHI: ['chinese', '!chi'],
    JPN: ['jpn', 'japanese'],
    KOR: ['kor', 'korean'],
    ITA: ['ita', 'italian'],
    LAT: ['latin', '!lat'],
    LIN: ['lin', 'linguistics'],
    ENV: ['env', 'environmental studies'],
    CLA: ['cla', 'classics'],
    HUM: ['hum', 'humanities'],
    THR: ['thr', 'theater', 'theatre'],
    DAN: ['dance', '!dan'],
    VIS: ['vis', 'visual arts'],
    APC: ['apc', 'applied math'],
    AMS: ['ams', 'american studies'],
    AAS: ['aas', 'african american studies'],
    CWR: ['cwr', 'creative writing'],
    COM: ['com', 'comparative literature', 'comp lit'],
    MSE: ['mse', 'materials science'],
    QCB: ['qcb', 'quantitative and computational biology'],
    PAW: ['paw'],
    CGS: ['cgs', 'cognitive science'],
    SAS: ['sas', 'south asian studies'],
    JRN: ['jrn', 'journalism'],
    ENT: ['ent', 'entrepreneurship'],
    FIN: ['fin', 'finance'],
    GSS: ['gss', 'gender and sexuality studies'],
  };

  // Three-letter words that come before a number without being a class ("set 324", "due 300").
  const NOT_COURSES = new Set([
    ...MONTH_SHORT, 'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun', 'the', 'and', 'for', 'due', 'set', 'lab', 'page', 'room',
    'all', 'any', 'are', 'but', 'can', 'day', 'get', 'got', 'has', 'had', 'her', 'him', 'its', 'let', 'new', 'now', 'off',
    'old', 'one', 'our', 'out', 'own', 'see', 'she', 'too', 'two', 'use', 'was', 'way', 'who', 'why', 'yes', 'yet', 'you',
    'top', 'add', 'ask', 'big', 'bit', 'box', 'car', 'cut', 'end', 'far', 'few', 'fix', 'fun', 'gym', 'job', 'key', 'lot',
    'man', 'map', 'mid', 'mix', 'net', 'nor', 'not', 'odd', 'pay', 'per', 'pop', 'put', 'red', 'row', 'run', 'say', 'six',
    'ten', 'tip', 'try', 'via', 'win', 'app', 'bad', 'bag', 'bed', 'buy', 'eat', 'fee', 'fit', 'hot', 'hey', 'how', 'did',
    'ago', 'til', 'tmr', 'tom', 'eod', 'ps', 'hw', 'ch', 'pg', 'rm', 'pm', 'am', 'at', 'by', 'in', 'on', 'to', 'of',
    'max', 'min', 'pts', 'run', 'lap', 'cal', 'mile', 'step', 'rep', 'sec',
  ]);

  const deptAliases = [];   // [alias, code, risky]
  for (const code of Object.keys(DEPARTMENTS)) {
    for (const raw of DEPARTMENTS[code]) {
      const risky = raw.startsWith('!');
      deptAliases.push([risky ? raw.slice(1) : raw, code, risky]);
    }
  }
  deptAliases.sort((a, b) => b[0].length - a[0].length);

  const escapeRE = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const DEPT_ALIAS_RE = new RegExp('\\b(' + deptAliases.map(([alias]) => escapeRE(alias).replace(/ /g, '\\s+')).join('|') + ')\\b', 'g');

  function aliasCode(said) {
    const flat = said.replace(/\s+/g, ' ');
    const found = deptAliases.find(([alias]) => alias === flat);
    return found ? { code: found[1], risky: found[2] } : null;
  }

  // ---------- Cleaning up what speech recognition wrote ----------

  /** "eleven fifty nine" → "11 59", "two oh two" → "2 02", "two hundred two" → "202", "twenty-one" → "21". */
  function wordsToNumbers(text) {
    const tokens = text.match(/[a-z]+(?:'[a-z]+)?|\d+|[^a-z\d]+/g) || [];
    const out = [];
    let i = 0;
    const isNum = (w) => w in ONES || w in TEENS || w in TENS;
    const sepOK = (s) => s !== undefined && /^[\s-]+$/.test(s);
    while (i < tokens.length) {
      const word = tokens[i];
      const previousWord = (() => { for (let j = out.length - 1; j >= 0; j--) if (/[a-z\d]/.test(out[j])) return out[j]; return ''; })();
      const nextWord = tokens[i + 2];
      if (!isNum(word) || (word === 'one' && !ONE_AFTER.has(previousWord) && !(nextWord && ONE_BEFORE.test(nextWord)))
          || (word === 'zero' && !(sepOK(tokens[i + 1]) && nextWord && isNum(nextWord)))) {
        out.push(word);
        i += 1;
        continue;
      }
      // Collect a run of number words (with "oh"/"and" inside it).
      const run = [];
      let j = i;
      while (j < tokens.length) {
        const w = tokens[j];
        if (isNum(w) || w === 'hundred' || (run.length && (w === 'oh' || (w === 'and' && run[run.length - 1] === 'hundred')))) {
          run.push(w);
          if (sepOK(tokens[j + 1]) && tokens[j + 2] !== undefined
              && (isNum(tokens[j + 2]) || tokens[j + 2] === 'hundred' || tokens[j + 2] === 'oh' || tokens[j + 2] === 'and')) {
            j += 2;
            continue;
          }
          j += 1;
          break;
        }
        break;
      }
      if (run[run.length - 1] === 'and' || run[run.length - 1] === 'oh') { run.pop(); j -= 2; }
      const numbers = [];
      let k = 0;
      while (k < run.length) {
        const w = run[k];
        if (w === 'oh' || w === 'zero') {
          if (run[k + 1] in ONES && run[k + 1] !== 'zero') { numbers.push('0' + ONES[run[k + 1]]); k += 2; } else { numbers.push('0'); k += 1; }
          continue;
        }
        let value = 0;
        if (w in ONES || w in TEENS) {
          value = w in ONES ? ONES[w] : TEENS[w];
          k += 1;
          if (run[k] === 'hundred') {
            value *= 100;
            k += 1;
            if (run[k] === 'and') k += 1;
            if (run[k] in TENS) { value += TENS[run[k]]; k += 1; if (run[k] in ONES && ONES[run[k]] > 0) { value += ONES[run[k]]; k += 1; } }
            else if (run[k] in TEENS) { value += TEENS[run[k]]; k += 1; }
            else if (run[k] in ONES && ONES[run[k]] > 0) { value += ONES[run[k]]; k += 1; }
          }
        } else if (w in TENS) {
          value = TENS[w];
          k += 1;
          if (run[k] in ONES && ONES[run[k]] > 0) { value += ONES[run[k]]; k += 1; }
        } else {
          k += 1;   // a stray "hundred"
          continue;
        }
        numbers.push(String(value));
      }
      out.push(numbers.join(' '));
      i = j;
    }
    return out.join('');
  }

  /** Lower-cased, numbers as digits, "p.m." as "pm", "c o s 3 24" as "cos 324". */
  function normalize(text) {
    let s = String(text || '').toLowerCase()
      .replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, ' - ')
      .replace(/\s+/g, ' ').trim();
    s = s.replace(/^["']+|["']+$/g, '').replace(/[.!?]+$/g, '').trim();
    s = fixHearing(s);
    // A comma where you paused is not a list: "pset 12 for mat 202, due thursday, to upcoming".
    s = s.replace(new RegExp(',\\s*(?=(?:due|by|before|on|at|to|into|onto|in|for|under|from|next|this|tomorrow|today|tonight|'
      + WEEKDAY_RE + '|' + MONTH_RE + ')\\b)', 'g'), ' ');
    // Ordinals in dates: "december twenty first", "the fifth".
    s = s.replace(/\b(twenty|thirty)[\s-](first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)\b/g,
      (m, tens, unit) => String(TENS[tens] + ORDINALS[unit]) + suffix(TENS[tens] + ORDINALS[unit]));
    s = s.replace(new RegExp('\\b' + MONTH_RE + '\\s+(?:the\\s+)?(' + Object.keys(ORDINALS).join('|') + ')\\b', 'g'),
      (m, month, ord) => month + ' ' + ORDINALS[ord] + suffix(ORDINALS[ord]));
    s = s.replace(new RegExp('\\b(on|the|by|until|till|before)\\s+(' + Object.keys(ORDINALS).join('|') + ')\\b(?!\\s+(?:one|ones|item|line|thing|to-?do))', 'g'),
      (m, lead, ord) => lead + ' ' + ORDINALS[ord] + suffix(ORDINALS[ord]));
    s = s.replace(new RegExp('\\b(' + Object.keys(ORDINALS).join('|') + ')\\s+of\\s+' + MONTH_RE, 'g'),
      (m, ord, month) => ORDINALS[ord] + suffix(ORDINALS[ord]) + ' of ' + month);
    s = wordsToNumbers(s);
    // "pset 3 four cos 324": "for" heard as "four".
    s = s.replace(/\b(\d{1,3})\s+4\s+(?:the\s+)?([a-z]{3,})(\s+\d{3})\b/g, (m, n, word, number) => (isDeptWord(word) ? n + ' for ' + word + number : m));
    s = s.replace(/\b(\d{1,2})\s*o'?\s?clock\b/g, '$1:00');
    s = s.replace(/\b(\d{1,2}(?::\d{2})?|\d{1,2} \d{2})\s*a\.?\s?m\.?(?![a-z])/g, '$1 am');
    s = s.replace(/\b(\d{1,2}(?::\d{2})?|\d{1,2} \d{2})\s*p\.?\s?m\.?(?![a-z])/g, '$1 pm');
    s = s.replace(/\b(\d{1,2})\.(\d{2})\s*(am|pm)\b/g, '$1:$2 $3');
    s = s.replace(/\bp[\s-]sets?\b/g, 'pset').replace(/\bpsets\b/g, 'pset');
    s = s.replace(/\b(ps|hw|pset|lab|quiz|exam|test|ch|chapter|lecture|week|unit|project|problem set)(\d+)\b/g, '$1 $2');
    s = s.replace(/\bto-do\b/g, 'to do').replace(/\btodos\b/g, 'to dos');
    // Letters spelled out: "c o s 324", "c.o.s. 324".
    s = s.replace(/\b([a-z])[\s.-]+([a-z])[\s.-]+([a-z])\.?\s+(?=\d)/g, (m, a, b, c) => (isDeptWord(a + b + c) ? a + b + c + ' ' : m));
    // A class number said in pieces: "cos 3 24", "mat 2 02", "orf 3 0 9", "cos 3 hundred 24".
    s = s.replace(/\b([a-z]{3,})\s+(\d)\s+(\d{2})\b(?!\s*(?:am|pm|:))/g, (m, word, a, b) => (isDeptWord(word) ? word + ' ' + a + b : m));
    s = s.replace(/\b([a-z]{3,})\s+(\d)\s+(\d)\s+(\d)\b/g, (m, word, a, b, c) => (isDeptWord(word) ? word + ' ' + a + b + c : m));
    // Spoken department names before a class number become the code: "math 202" → "mat 202".
    s = s.replace(new RegExp(DEPT_ALIAS_RE.source + '\\s*-?\\s*(\\d{3}[a-z]?)\\b', 'g'), (m, alias, number) => {
      const found = aliasCode(alias);
      return found ? found.code.toLowerCase() + ' ' + number : m;
    });
    return s.replace(/\s+/g, ' ').trim();
  }

  /**
   * Common ways speech recognition mishears these commands: "piece set" for pset, "homepage" in one word,
   * "two home page" for "to home page", "up coming", "home work", "at pset 3" for "add pset 3".
   */
  function fixHearing(text) {
    let s = ' ' + text + ' ';
    s = s.replace(/\b(?:p|pee|pea|pe|piece|peace|pieces|peas|pes|ps)\.?[\s-]*(?:sets?|sat|sit)\b/g, 'pset');
    s = s.replace(/\bpsets\b/g, 'pset');
    s = s.replace(/\bhome[\s-]?works?\b/g, 'homework');
    s = s.replace(/\bup[\s-]+coming\b/g, 'upcoming');
    s = s.replace(/\bhome[\s-]?(?:pages?|screens?)\b|\bhomepage\b|\bhomescreen\b|\bmain page\b|\bfront page\b/g, 'home page');
    s = s.replace(/\b(?:to[\s-]?do|todo)s?[\s-]+lists?\b/g, 'to do list');
    s = s.replace(/\b(?:two|too)\s+(?=(?:the\s+|my\s+)?(?:home|upcoming|done|finished|completed|to do list)\b)/g, 'to ');
    s = s.replace(/\bin\s?to\s+(?=(?:the\s+|my\s+)?(?:home|upcoming|done)\b)/g, 'into ');
    s = s.replace(/\b(pset|homework|lab|quiz|chapter|exam|project|problem set|ps|hw|lecture|reading|essay|paper)\s+(?:number|no\.?|#)\s*(?=\d|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)/g, '$1 ');
    s = s.replace(/\bcheck[\s-]of\b/g, 'check off').replace(/^\s*on[\s-]check\b/, ' uncheck');
    // A command said in the past tense ("moved study for COS to done", "added pset 3 …") is still the command.
    s = s.replace(/^\s*(moved|added|deleted|removed|marked|renamed|pushed|checked off|unchecked|created|put)\b/, (m, verb) => ' ' + ({
      moved: 'move', added: 'add', deleted: 'delete', removed: 'remove', marked: 'mark', renamed: 'rename', pushed: 'push',
      'checked off': 'check off', unchecked: 'uncheck', created: 'create', put: 'put',
    })[verb]);
    return s.trim();
  }

  function isDeptWord(word) {
    return !!aliasCode(word) || /^[a-z]{3}$/.test(word) && !NOT_COURSES.has(word);
  }

  function suffix(n) {
    if (n % 100 >= 11 && n % 100 <= 13) return 'th';
    return ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th';
  }

  // ---------- Sounds-like: words the recognizer heard wrong ----------
  // "pset 3 for cos 324" can come out as "pizza at three for coast through 24". Matching by sound against your own
  // classes (and words like "pset") puts it back. A class is only swapped in when its number matches exactly.

  /** A rough pronunciation key: "pset", "pizza at" and "piece set" all give "pst"; "cos" and "cause" give "ks". */
  function soundKey(text) {
    let w = String(text || '').toLowerCase().replace(/[^a-z]/g, '');
    if (!w) return '';
    w = w.replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/^x/, 's')
      .replace(/ph/g, 'f').replace(/ght/g, 't').replace(/gh(?![aeiou])/g, '')
      .replace(/ck/g, 'k').replace(/sch/g, 'sk').replace(/tch/g, 'C').replace(/ch/g, 'C').replace(/sh/g, 'S').replace(/th/g, 'T')
      .replace(/qu/g, 'kw').replace(/q/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/x/g, 'ks')
      .replace(/z/g, 's').replace(/dg(?=[eiy])/g, 'j').replace(/g(?=[eiy])/g, 'j').replace(/v/g, 'f').replace(/w(?![aeiou])/g, '');
    const first = /[aeiouy]/.test(w[0]) ? 'A' : w[0];
    return (first + w.slice(1).replace(/[aeiouyhw]/g, '')).replace(/(.)\1+/g, '$1');
  }

  const DIGIT_SOUNDS = {
    zero: '0', oh: '0', o: '0', one: '1', won: '1', two: '2', to: '2', too: '2', three: '3', through: '3', thru: '3',
    tree: '3', free: '3', four: '4', for: '4', fore: '4', five: '5', six: '6', seven: '7', eight: '8', ate: '8', nine: '9',
  };
  const NOT_A_DEPARTMENT = new Set(['to', 'for', 'the', 'and', 'add', 'at', 'due', 'done', 'home', 'page', 'move', 'delete',
    'check', 'mark', 'put', 'set', 'pset', 'from', 'with', 'by', 'on', 'in', 'my', 'it', 'is', 'up', 'off', 'a', 'an', 'of',
    'class', 'call', 'case', 'kiss', 'keys', 'kids', 'cats']);
  // Real words that sound like "pset" but mean themselves ("discussion post 3").
  const NOT_PSET = new Set(['post', 'posts', 'paste', 'past', 'pest', 'posit', 'passed', 'pissed', 'paused', 'pieced', 'pasta', 'pesto']);

  /** Your classes: from Upcoming and Done, and any class codes written on Home ("COS 324"). */
  function knownCourses(ctx) {
    if (ctx._known) return ctx._known;
    const set = new Map();
    for (const c of ctx.courses || []) if (c) set.set(c.toUpperCase(), c);
    for (const line of ctx.lines || []) {
      const re = /\b([A-Za-z]{3})\s?-?(\d{3}[A-Za-z]?)\b/g;
      let m;
      while ((m = re.exec(line.text || ''))) {
        if (NOT_COURSES.has(m[1].toLowerCase())) continue;
        const code = m[1].toUpperCase() + ' ' + m[2].toUpperCase();
        if (!set.has(code)) set.set(code, code);
      }
    }
    ctx._known = [...set.values()];
    return ctx._known;
  }

  function soundsLikeDepartment(words, dept) {
    const said = words.join('');
    if (NOT_A_DEPARTMENT.has(said)) return false;
    if (said === dept.toLowerCase()) return true;
    const alias = aliasCode(words.join(' '));
    if (alias && alias.code === dept) return true;
    const a = soundKey(said), b = soundKey(dept);
    if (!a || !b) return false;
    return a === b || (a[0] === b[0] && Math.min(a.length, b.length) >= 2 && editDistance(a, b) <= 1);
  }

  /** "coast through 24" → "cos 324" when you take COS 324; "pizza at 3 for cos 324" → "pset 3 for cos 324". */
  function fixSounds(s, ctx) {
    let tokens = s.split(' ');
    let hasCourse = false;
    for (const course of knownCourses(ctx)) {
      const m = /^([A-Za-z]{3}) (\d{3})/.exec(course.toUpperCase());
      if (!m) continue;
      const [, dept, number] = m;
      for (let i = 0; i < tokens.length; i++) {
        for (const span of [1, 2]) {
          const words = tokens.slice(i, i + span);
          if (words.length < span || words.some((w) => /\d/.test(w))) continue;
          if (!soundsLikeDepartment(words, dept)) continue;
          let digits = '';
          let j = i + span;
          while (j < tokens.length && digits.length < 3) {
            const t = tokens[j];
            const d = /^\d+$/.test(t) ? t : DIGIT_SOUNDS[t];
            if (d == null) break;
            digits += d;
            j += 1;
          }
          if (digits !== number || /^(?:am|pm|o'?clock)$/.test(tokens[j] || '')) continue;
          tokens = [...tokens.slice(0, i), dept.toLowerCase(), number, ...tokens.slice(j)];
          hasCourse = true;
          break;
        }
      }
    }
    if (!hasCourse) hasCourse = !!findCourse(tokens.join(' '), ctx, { allowBare: false });
    // "pset": one to three words that sound like it, then a number.
    for (let i = 0; i < tokens.length; i++) {
      for (const span of [3, 2, 1]) {
        const words = tokens.slice(i, i + span);
        const next = tokens[i + span];
        if (words.length < span || !next || !/^\d+$/.test(next) || words.some((w) => /\d/.test(w))) continue;
        if (words[0] === 'pset' || (span === 1 && NOT_PSET.has(words[0]))) continue;
        if (words.some((w) => ['to', 'for', 'add', 'the', 'and', 'due', 'move', 'delete', 'check'].includes(w))) continue;
        const endsLikeSet = /^(?:set|sets|sat|sit)$/.test(words[words.length - 1]);
        if (soundKey(words.join('')) === 'pst' && (hasCourse || endsLikeSet)) {
          tokens = [...tokens.slice(0, i), 'pset', ...tokens.slice(i + span)];
          break;
        }
      }
    }
    return tokens.join(' ');
  }

  // ---------- Classes ----------

  const COURSE_RE = /\b([a-z]{3})\s?-?(\d{3}[a-z]?)\b/g;

  /** The class mentioned in text, as "MAT 202" (or a department you have a class in, like "COS"). */
  function findCourse(text, ctx, { allowBare = true } = {}) {
    const known = knownCourses(ctx);
    COURSE_RE.lastIndex = 0;
    let match;
    while ((match = COURSE_RE.exec(text))) {
      const letters = match[1];
      const code = letters.toUpperCase() + ' ' + match[2].toUpperCase();
      if (known.some((c) => c.toUpperCase() === code)) return { course: knownCase(code, known), span: [match.index, match.index + match[0].length] };
      if (NOT_COURSES.has(letters)) continue;
      // A misheard department with the number of a class you have: "matt 202" → MAT 202.
      const sameNumber = known.filter((c) => c.toUpperCase().endsWith(' ' + match[2].toUpperCase()));
      const close = sameNumber.find((c) => editDistance(c.slice(0, 3).toLowerCase(), letters) <= 1);
      return { course: close || code, span: [match.index, match.index + match[0].length] };
    }
    // A known class with a misheard department, said as two words: "orphan 309".
    const numberMatch = /\b([a-z]+)\s+(\d{3})\b/g;
    while ((match = numberMatch.exec(text))) {
      const word = match[1];
      const sameNumber = known.filter((c) => c.toUpperCase().endsWith(' ' + match[2]));
      const alias = aliasCode(word);
      const hit = sameNumber.find((c) => (alias && c.toUpperCase().startsWith(alias.code + ' '))
        || editDistance(c.slice(0, 3).toLowerCase(), word) <= 1 || (word.length > 3 && editDistance(c.slice(0, 3).toLowerCase(), word.slice(0, 3)) === 0));
      if (hit) return { course: hit, span: [match.index, match.index + match[0].length] };
    }
    if (!allowBare) return null;
    // Just the department: "study for cos", "the math pset".
    DEPT_ALIAS_RE.lastIndex = 0;
    while ((match = DEPT_ALIAS_RE.exec(text))) {
      const found = aliasCode(match[1]);
      if (!found) continue;
      const inDept = known.filter((c) => c.toUpperCase().startsWith(found.code + ' ') || c.toUpperCase() === found.code);
      const knownDept = inDept.length > 0 || sectionDepartments(ctx).has(found.code);
      if (found.risky && !knownDept) continue;
      if (!knownDept && match[1].length < 3) continue;   // "cs" alone only when you take COS
      return {
        course: inDept.length === 1 ? inDept[0] : found.code, dept: found.code, bare: true,
        span: [match.index, match.index + match[0].length],
      };
    }
    return null;
  }

  function knownCase(code, known) { return known.find((c) => c.toUpperCase() === code.toUpperCase()) || code; }

  function sectionDepartments(ctx) {
    if (ctx._sectionDepts) return ctx._sectionDepts;
    const depts = new Set();
    for (const section of sections(ctx)) if (section.dept) depts.add(section.dept);
    for (const c of ctx.courses || []) if (/^[A-Za-z]{3}\b/.test(c)) depts.add(c.slice(0, 3).toUpperCase());
    ctx._sectionDepts = depts;
    return depts;
  }

  function departmentOf(course) {
    const m = /^([A-Za-z]{2,4})\b/.exec(course || '');
    return m ? m[1].toUpperCase() : '';
  }

  // ---------- Dates ----------

  function startOfDay(date) { const d = new Date(date.getTime()); d.setHours(0, 0, 0, 0); return d; }
  function addDays(date, n) { const d = new Date(date.getTime()); d.setDate(d.getDate() + n); return d; }

  /**
   * Finds when something is due in (normalized) text. Weekdays mean the next one coming: on a Tuesday "thursday" is
   * in two days, on a Friday it's next week's. A day without a time means 11:59 PM; a time without a day means the
   * next time it comes round. Returns { due: Date | null, hasTime, noDate, spans }.
   */
  function parseWhen(text, now) {
    const spans = [];
    let day = null;
    let time = null;
    let noDate = false;
    let defaultTime = null;
    const today = startOfDay(now);
    const used = (start, end) => spans.some(([s, e]) => start < e && end > s);
    const take = (regex, handle) => {
      const re = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : regex.flags + 'g');
      let m;
      while ((m = re.exec(text))) {
        if (m[0].length === 0) { re.lastIndex += 1; continue; }
        const start = m.index;
        const end = m.index + m[0].length;
        if (used(start, end)) continue;
        if (handle(m) !== false) spans.push([start, end]);
      }
    };
    const pre = '(?:(?:due|on|at|by|before|until|till|for|this|around|about)\\s+)*';
    const fixYear = (date, hadYear) => {
      if (!hadYear && date < today && (today - date) > 30 * 86400000) date.setFullYear(date.getFullYear() + 1);
      return date;
    };
    const setDay = (d) => { if (!day) day = d; };
    const setTime = (h, m) => { if (!time) time = [h, m]; };
    const monthIndex = (word) => MONTH_SHORT.indexOf(word.slice(0, 3));

    take(/\b(?:with\s+)?(?:no|without\s+an?|without)\s+(?:due\s+)?(?:date|deadline)\b|\bundated\b|\bno\s+due\s+date\b|\bwhenever\b|\bsometime\b|\bat\s+some\s+point\b/, () => { noDate = true; });

    // Times.
    take(new RegExp(pre + '\\b(\\d{1,2})(?::(\\d{2})|\\s(\\d{2}))?\\s*(am|pm)\\b'), (m) => {
      let hour = Number(m[1]);
      const minute = Number(m[2] || m[3] || 0);
      if (hour > 12 || minute > 59 || hour === 0) return false;
      if (m[4] === 'pm' && hour < 12) hour += 12;
      if (m[4] === 'am' && hour === 12) hour = 0;
      setTime(hour, minute);
    });
    take(new RegExp(pre + '\\b(\\d{1,2})(\\d{2})\\s*(am|pm)\\b'), (m) => {
      let hour = Number(m[1]);
      const minute = Number(m[2]);
      if (hour > 12 || hour === 0 || minute > 59) return false;
      if (m[3] === 'pm' && hour < 12) hour += 12;
      if (m[3] === 'am' && hour === 12) hour = 0;
      setTime(hour, minute);
    });
    take(new RegExp(pre + '\\b(\\d{1,2}):(\\d{2})\\b'), (m) => {
      let hour = Number(m[1]);
      const minute = Number(m[2]);
      if (hour > 23 || minute > 59) return false;
      if ((hour >= 1 && hour <= 7) || (hour === 11 && minute === 59)) hour += 12;   // "11:59" means the night
      setTime(hour, minute);
    });
    take(new RegExp(pre + '\\b(half|quarter)\\s+(past|after|to|before|til)\\s+(\\d{1,2})\\b'), (m) => {
      let hour = Number(m[3]);
      if (hour < 1 || hour > 12) return false;
      let minute = m[1] === 'half' ? 30 : 15;
      if (m[2] === 'to' || m[2] === 'before' || m[2] === 'til') { hour -= 1; minute = 60 - minute; if (hour === 0) hour = 12; }
      if (hour >= 1 && hour <= 7) hour += 12;
      setTime(hour, minute);
    });
    take(new RegExp(pre + '\\b(noon|midday|lunch ?time)\\b'), () => setTime(12, 0));
    take(new RegExp(pre + '\\bmidnight\\b'), () => setTime(23, 59));
    take(/\b(?:by\s+|at\s+)?(?:the\s+)?end\s+of\s+(?:the\s+)?day\b|\beod\b/, () => { setTime(23, 59); setDay(today); });
    take(new RegExp('\\b(?:at|by|before|around)\\s+(\\d{1,2})\\b(?!\\s*(?:st|nd|rd|th|/|:|days?|weeks?|hours?|minutes?|mins?|of\\b))'), (m) => {
      let hour = Number(m[1]);
      if (hour < 1 || hour > 12) return false;
      if (hour <= 7) hour += 12;
      if (hour === 12) hour = 12;
      setTime(hour, 0);
    });

    // Days.
    take(new RegExp(pre + '\\b' + MONTH_RE + '\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b'), (m) => {
      const month = monthIndex(m[1]);
      const year = m[3] ? Number(m[3]) : today.getFullYear();
      const date = new Date(year, month, Number(m[2]));
      if (date.getMonth() !== month) return false;
      setDay(fixYear(date, !!m[3]));
    });
    take(new RegExp(pre + '\\b(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?' + MONTH_RE + '\\b'), (m) => {
      const month = monthIndex(m[2]);
      const date = new Date(today.getFullYear(), month, Number(m[1]));
      if (date.getMonth() !== month) return false;
      setDay(fixYear(date, false));
    });
    take(new RegExp(pre + '\\b(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?\\b'), (m) => {
      const month = Number(m[1]) - 1;
      let year = m[3] ? Number(m[3]) : today.getFullYear();
      if (year < 100) year += 2000;
      const date = new Date(year, month, Number(m[2]));
      if (month < 0 || month > 11 || date.getMonth() !== month) return false;
      setDay(fixYear(date, !!m[3]));
    });
    take(new RegExp(pre + '\\b(?:the\\s+)?day\\s+after\\s+(?:tomorrow|tmrw)\\b'), () => setDay(addDays(today, 2)));
    take(new RegExp(pre + '\\b(today|tonight|tmrw|tmr|tomorrow|tomorrow\'s)\\b(?:\\s+(morning|afternoon|evening|night))?'), (m) => {
      setDay(m[1] === 'today' || m[1] === 'tonight' ? today : addDays(today, 1));
      const part = m[2] || (m[1] === 'tonight' ? 'night' : null);
      if (part) defaultTime = partOfDay(part);
    });
    take(new RegExp(pre + '\\bin\\s+(\\d{1,3}|a|an|one|a\\s+couple(?:\\s+of)?|a\\s+few)\\s+(days?|weeks?|months?)\\b'), (m) => {
      const n = /^\d+$/.test(m[1]) ? Number(m[1]) : /couple/.test(m[1]) ? 2 : /few/.test(m[1]) ? 3 : 1;
      if (m[2].startsWith('day')) setDay(addDays(today, n));
      else if (m[2].startsWith('week')) setDay(addDays(today, 7 * n));
      else { const d = new Date(today.getTime()); d.setMonth(d.getMonth() + n); setDay(d); }
    });
    take(new RegExp(pre + '\\b(\\d{1,2}|a|an|one)\\s+(days?|weeks?)\\s+from\\s+(now|today|tomorrow)\\b'), (m) => {
      const n = /^\d+$/.test(m[1]) ? Number(m[1]) : 1;
      const base = m[3] === 'tomorrow' ? addDays(today, 1) : today;
      setDay(addDays(base, m[2].startsWith('week') ? 7 * n : n));
    });
    take(new RegExp(pre + '\\b(?:a\\s+)?week\\s+from\\s+' + WEEKDAY_RE + '\\b'), (m) => setDay(addDays(nextWeekday(today, m[1], false), 7)));
    take(new RegExp(pre + '\\b(?:(next|this|coming|this\\s+coming|following)\\s+)?' + WEEKDAY_RE + '(?:\\s+(after\\s+next|next\\s+week|of\\s+next\\s+week|this\\s+week|of\\s+this\\s+week))?\\b(?:\\s+(morning|afternoon|evening|night))?'), (m) => {
      const which = m[1] || '';
      const later = m[3] || '';
      let date;
      if (/next\s+week/.test(later)) date = weekdayInWeek(today, m[2], 1);
      else if (/this\s+week/.test(later)) date = weekdayInWeek(today, m[2], 0);
      else date = nextWeekday(today, m[2], which === 'next' || which === 'following');
      if (/after\s+next/.test(later)) date = addDays(date, 7);
      setDay(date);
      if (m[4]) defaultTime = partOfDay(m[4]);
    });
    take(new RegExp(pre + '\\bnext\\s+week\\s+' + WEEKDAY_RE + '\\b'), (m) => setDay(weekdayInWeek(today, m[1], 1)));
    take(new RegExp(pre + '\\b(?:the\\s+)?(?:end\\s+of\\s+(?:the\\s+|this\\s+)?week|week\'?s\\s+end)\\b'), () => setDay(weekdayInWeek(today, 'friday', today.getDay() === 6 ? 1 : 0)));
    take(new RegExp(pre + '\\b(?:the\\s+)?(?:end\\s+of\\s+(?:the\\s+|this\\s+)?month)\\b'), () => setDay(new Date(today.getFullYear(), today.getMonth() + 1, 0)));
    take(new RegExp(pre + '\\b(?:this\\s+)?weekend\\b'), () => setDay(nextWeekday(today, 'sunday', false)));
    take(new RegExp(pre + '\\bnext\\s+week\\b'), () => setDay(addDays(today, 7)));
    take(new RegExp(pre + '\\bnext\\s+month\\b'), () => { const d = new Date(today.getTime()); d.setMonth(d.getMonth() + 1); setDay(d); });
    take(new RegExp(pre + '\\b(?:on\\s+)?the\\s+(\\d{1,2})(?:st|nd|rd|th)\\b'), (m) => {
      const n = Number(m[1]);
      if (n < 1 || n > 31) return false;
      let date = new Date(today.getFullYear(), today.getMonth(), n);
      if (date < today) date = new Date(today.getFullYear(), today.getMonth() + 1, n);
      setDay(date);
    });
    take(new RegExp(pre + '\\b(?:in\\s+the\\s+)?(morning|afternoon|evening|tonight)\\b'), (m) => { defaultTime = partOfDay(m[1]); if (m[1] === 'tonight') setDay(today); });
    take(new RegExp(pre + '\\bat\\s+night\\b'), () => { defaultTime = partOfDay('night'); });

    if (noDate) return { due: null, hasTime: false, noDate: true, spans };
    if (!day && !time && !defaultTime) return { due: null, hasTime: false, noDate: false, spans };
    const [hour, minute] = time || defaultTime || [23, 59];
    let due;
    if (day) {
      due = new Date(day.getTime());
      due.setHours(hour, minute, 0, 0);
    } else {
      // Only a time: the next time it comes round.
      due = new Date(today.getTime());
      due.setHours(hour, minute, 0, 0);
      if (due < now) due = addDays(due, 1);
    }
    return { due, hasTime: !!(time || defaultTime), noDate: false, spans };
  }

  function partOfDay(word) {
    switch (word) {
      case 'morning': return [9, 0];
      case 'afternoon': return [15, 0];
      case 'evening': return [19, 0];
      default: return [23, 59];   // night, tonight
    }
  }

  function weekdayIndex(word) { return WEEKDAY_WORDS.findIndex((names) => names.includes(word)); }

  /** The next one coming (today counts); "next" on the same day means a week from today. */
  function nextWeekday(today, word, next) {
    const target = weekdayIndex(word);
    let ahead = (target - today.getDay() + 7) % 7;
    if (next && ahead === 0) ahead = 7;
    return addDays(today, ahead);
  }

  /** That weekday in this week (0) or next week (1), weeks starting on Monday. */
  function weekdayInWeek(today, word, weeksAhead) {
    const target = weekdayIndex(word);
    const mondayOffset = (today.getDay() + 6) % 7;
    const monday = addDays(today, -mondayOffset + 7 * weeksAhead);
    return addDays(monday, (target + 6) % 7);
  }

  function removeSpans(text, spans) {
    let out = text;
    for (const [start, end] of [...spans].sort((a, b) => b[0] - a[0])) out = out.slice(0, start) + ' ' + out.slice(end);
    return out.replace(/\s+/g, ' ').trim();
  }

  /** "Thu, Dec 24 at 11:59 PM" (with "today"/"tomorrow" when that's what it is). */
  function describeDue(seconds, nowMS) {
    if (seconds == null) return 'no date';
    const date = new Date(seconds * 1000);
    const now = new Date(nowMS || Date.now());
    const days = Math.round((startOfDay(date) - startOfDay(now)) / 86400000);
    let hour = date.getHours();
    const minute = date.getMinutes();
    const ampm = hour >= 12 ? 'PM' : 'AM';
    hour = hour % 12 || 12;
    const clock = hour + ':' + String(minute).padStart(2, '0') + ' ' + ampm;
    const dayText = days === 0 ? 'today' : days === 1 ? 'tomorrow'
      : DAY_SHORT[date.getDay()] + ', ' + MONTH_LABEL[date.getMonth()] + ' ' + date.getDate()
        + (date.getFullYear() !== now.getFullYear() ? ', ' + date.getFullYear() : '');
    return dayText + ' at ' + clock;
  }

  // ---------- Your lists ----------

  /** Home page labels ("COS:", "## MAT 202", "General Over Break:") and the lines under each. */
  function sections(ctx) {
    if (ctx._sections) return ctx._sections;
    const lines = ctx.lines || [];
    const result = [];
    let current = null;
    lines.forEach((line, index) => {
      const text = (line.text || '').trim();
      const isLabel = line.kind === 'heading' || line.kind === 'title' || (line.kind === 'text' && /:\s*$/.test(text) && text.length <= 60);
      if (isLabel) {
        const name = text.replace(/:\s*$/, '').trim();
        const code = (/\b([A-Za-z]{3})\s?-?(\d{3}[A-Za-z]?)\b/.exec(name) || [])[0];
        let dept = code ? code.slice(0, 3).toUpperCase() : '';
        if (!dept) { const found = aliasCode(name.toLowerCase()); if (found) dept = found.code; }
        if (!dept && /^[A-Za-z]{2,4}$/.test(name) && !/^(today|general|misc|todo|done|notes?)$/i.test(name)) dept = name.toUpperCase();
        current = { id: line.id, index, name, kind: line.kind, dept, course: code ? code.toUpperCase().replace(/\s?-?(\d)/, ' $1') : dept, last: line.id, lastIndex: index };
        result.push(current);
      } else if (current && text) {
        current.last = line.id;
        current.lastIndex = index;
      }
    });
    ctx._sections = result;
    return result;
  }

  function sectionOfLine(ctx, lineID) {
    const lines = ctx.lines || [];
    const index = lines.findIndex((l) => l.id === lineID);
    let found = null;
    for (const section of sections(ctx)) if (section.index < index) found = section;
    return found;
  }

  function lineCourse(ctx, line) {
    const own = findCourse(normalize(line.text || ''), ctx);
    if (own) return own.course;
    const section = sectionOfLine(ctx, line.id);
    return section ? section.course : '';
  }

  /** Everything you could mean, as one list: Home lines and assignments. A checked Home to-do and its Done copy are twins. */
  function entities(ctx) {
    if (ctx._entities) return ctx._entities;
    const list = [];
    const byLine = new Map();
    for (const a of ctx.assignments || []) {
      if (a.homeLine) byLine.set(a.homeLine, a.id);
      list.push({
        ref: { type: 'a', id: a.id }, list: a.done ? 'done' : 'upcoming', text: a.title || '', course: a.course || '',
        due: a.undated ? null : a.due, done: !!a.done, twin: a.homeLine ? { type: 'b', id: a.homeLine } : null, item: a,
      });
    }
    for (const line of ctx.lines || []) {
      if (!(line.text || '').trim()) continue;
      const isLabel = line.kind === 'heading' || line.kind === 'title';
      const twin = byLine.get(line.id);
      list.push({
        ref: { type: 'b', id: line.id }, list: 'home', text: line.text, course: lineCourse(ctx, line), kind: line.kind,
        checked: !!line.checked, label: isLabel, twin: twin ? { type: 'a', id: twin } : null, item: line,
      });
    }
    ctx._entities = list;
    return list;
  }

  const sameRef = (a, b) => !!a && !!b && a.type === b.type && a.id === b.id;
  const entityOf = (ctx, ref) => entities(ctx).find((e) => sameRef(e.ref, ref));
  const quoted = (text) => '“' + String(text).trim() + '”';
  const nameOf = (e) => quoted(e.text);
  const LIST_NAME = { home: 'Home', upcoming: 'Upcoming', done: 'Done' };

  // ---------- Matching what you said to what's on your lists ----------

  const STOP = new Set(['the', 'a', 'an', 'my', 'our', 'your', 'for', 'of', 'to', 'in', 'on', 'at', 'from', 'with', 'and', 'or',
    'list', 'item', 'items', 'task', 'tasks', 'thing', 'things', 'one', 'ones', 'page', 'tab', 'section', 'please', 'that',
    'this', 'these', 'those', 'called', 'named', 'titled', 'about', 'due', 'entry', 'line', 'lines', 'todo', 'to', 'do',
    'it', 'is', 'thats', 'whole', 'just', 'also', 'again', 'there', 'here', 'reminder']);
  const RELATED = [['pset', 'homework', 'assignment', 'hw'], ['exam', 'test', 'midterm', 'final'], ['paper', 'essay'],
    ['study', 'review'], ['reading', 'read'], ['lecture', 'class'], ['presentation', 'talk'], ['quiz', 'test']];

  /** Words for comparing: lower case, numbers as digits, "problem set" → "pset", no plural s. */
  function canon(text) {
    let s = normalize(text).replace(/&/g, ' and ').replace(/'/g, '').replace(/[^a-z0-9]+/g, ' ');
    s = s.replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2').replace(/\b(\d+) (st|nd|rd|th)\b/g, '$1');
    s = s.replace(/\bproblem sets?\b/g, 'pset').replace(/\bp sets?\b/g, 'pset').replace(/\bps (\d)/g, 'pset $1')
      .replace(/\bhome ?works?\b/g, 'homework').replace(/\bh ?w\b/g, 'homework').replace(/\bmid ?terms?\b/g, 'midterm')
      .replace(/\bto ?dos?\b/g, 'todo').replace(/\bassignments\b/g, 'assignment');
    return s.split(' ').filter(Boolean).map((w) => (w.length > 3 && /[^s]s$/.test(w) && !/(ss|us|is|ys)$/.test(w) ? w.slice(0, -1) : w)).join(' ');
  }

  function tokens(text) { return canon(text).split(' ').filter((w) => w && !STOP.has(w)); }

  function editDistance(a, b) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > 2) return 3;
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let previous = row[0];
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const current = row[j];
        row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
        previous = current;
      }
    }
    return row[b.length];
  }

  function wordScore(p, t) {
    if (p === t) return 1;
    const pn = /^\d+$/.test(p), tn = /^\d+$/.test(t);
    if (pn || tn) return 0;
    if (RELATED.some((group) => group.includes(p) && group.includes(t))) return 0.6;
    if (p.length >= 3 && t.length >= 3 && (t.startsWith(p) || p.startsWith(t))) return 0.75;
    const d = editDistance(p, t);
    if (d === 1 && Math.min(p.length, t.length) >= 4) return 0.8;
    if (p.length >= 4 && t.length >= 4 && soundKey(p) === soundKey(t)) return 0.8;
    if (d === 2 && Math.min(p.length, t.length) >= 7) return 0.6;
    return 0;
  }

  /** What a spoken phrase says, ready for comparing: its class (if any) and its other words. */
  function phraseInfo(phrase, ctx) {
    const norm = normalize(phrase);
    const said = findCourse(norm, ctx);
    return { said, P: tokens(said ? removeSpans(norm, [said.span]) : norm) };
  }

  /** How well a spoken phrase fits an item (0–1). */
  function fit(info, entity) {
    const { said, P } = info;
    if (!entity._T) { entity._T = tokens(entity.text); entity._C = entity.course ? tokens(entity.course) : []; }
    const T = entity._T;
    const courseT = entity._C;
    let score;
    if (!P.length) {
      score = said ? 0.5 : 0;
      if (said && T.length && T.join(' ') === tokens(said.course).join(' ')) score = 0.95;
    } else {
      const weight = (w) => (/^\d+$/.test(w) ? 2 : 1);
      let total = 0, got = 0, numberClash = false;
      const usedT = new Set();
      for (const p of P) {
        total += weight(p);
        let best = 0, bestIndex = -1;
        T.forEach((t, index) => { const s = wordScore(p, t); if (s > best) { best = s; bestIndex = index; } });
        if (best < 1 && /^\d+$/.test(p)) {
          if (T.some((t) => /^\d+$/.test(t))) numberClash = true;
          if (courseT.includes(p)) { best = 0.9; bestIndex = -1; }
        }
        if (bestIndex >= 0 && best >= 0.75) usedT.add(bestIndex);
        got += weight(p) * best;
      }
      const phraseCover = got / total;
      const saidDept = said ? departmentOf(said.course) || said.dept : '';
      let tTotal = 0, tGot = 0;
      T.forEach((t, index) => {
        const w = /^\d+$/.test(t) ? 2 : 1;
        tTotal += w;
        if (usedT.has(index) || (saidDept && (t === saidDept.toLowerCase() || (said.course && tokens(said.course).includes(t))))) tGot += w;
      });
      const itemCover = tTotal ? tGot / tTotal : 0;
      score = 0.75 * phraseCover + 0.25 * itemCover;
      const flatP = P.join(' '), flatT = T.join(' ');
      if (flatP === flatT) score = Math.max(score, 0.98);
      else if (flatT && (' ' + flatT + ' ').includes(' ' + flatP + ' ')) score = Math.max(score, 0.82 + 0.15 * itemCover);
      if (numberClash) score *= 0.35;
    }
    if (said) {
      const saidDept = departmentOf(said.course) || said.dept;
      const itemDept = departmentOf(entity.course);
      if (entity.course && (entity.course.toUpperCase() === String(said.course).toUpperCase() || (said.bare && itemDept === saidDept))) score += 0.1;
      else if (entity.course && itemDept !== saidDept) score -= 0.3;
      else if (!entity.course && !T.includes(saidDept.toLowerCase())) score -= 0.15;
    }
    return Math.max(0, Math.min(1, score));
  }

  const STRONG = 0.7;
  const OK = 0.55;

  /**
   * Finds what a phrase refers to among candidates. Returns { found: [entity] } when it's clear,
   * { choices: [entity] } when several fit about equally, or { missing: true }.
   */
  function lookUp(phrase, candidates, ctx, { many = false } = {}) {
    const cleaned = phrase.replace(/^(?:the|my|a|an|that|this)\s+/, '').trim();
    if (!cleaned) return { missing: true };
    const info = phraseInfo(cleaned, ctx);
    const scored = candidates.map((e) => ({ e, s: fit(info, e) })).filter((x) => x.s > 0.3).sort((a, b) => b.s - a.s);
    // A checked Home to-do and its Done copy are the same thing: keep the better one.
    const kept = [];
    for (const x of scored) {
      if (kept.some((k) => sameRef(k.e.twin, x.e.ref) || sameRef(k.e.ref, x.e.twin))) continue;
      kept.push(x);
    }
    if (!kept.length || kept[0].s < OK) return { missing: true, near: kept.slice(0, 3).map((x) => x.e) };
    const best = kept[0];
    if (many) {
      const all = kept.filter((x) => x.s >= Math.max(OK, best.s - 0.08));
      return { found: all.map((x) => x.e) };
    }
    const rivals = kept.filter((x) => x !== best && x.s >= best.s - 0.1 && x.s >= OK);
    if (rivals.length && !(best.s >= 0.97 && rivals.every((r) => r.s < 0.9))) {
      return { choices: [best, ...rivals].slice(0, 5).map((x) => x.e) };
    }
    return { found: [best.e], score: best.s };
  }

  /** "pset 3 and pset 4", "call mom, email ta and buy milk": several things, if each one is on a list. */
  function lookUpSeveral(phrase, candidates, ctx) {
    const whole = lookUp(phrase, candidates, ctx);
    if (whole.found && (whole.score || 0) >= 0.85) return whole;
    const parts = phrase.split(/\s*(?:,\s*(?:and\s+)?|\s+and\s+|\s+&\s+|\s+as well as\s+)\s*/).map((p) => p.trim()).filter(Boolean);
    if (parts.length > 1) {
      const results = parts.map((part) => lookUp(part, candidates, ctx));
      if (results.every((r) => r.found || r.choices)) {
        const firstChoice = results.find((r) => r.choices);
        if (firstChoice) return firstChoice;
        const found = [];
        for (const r of results) for (const e of r.found) if (!found.includes(e)) found.push(e);
        return { found };
      }
    }
    return whole;
  }

  // ---------- Reading a command ----------

  const LIST_WORD = '(home|upcoming|done|finished|completed|to ?do list|todo list|deadlines|assignments)';
  function listOf(word) {
    if (!word) return null;
    if (/^home|to ?do list|todo list/.test(word)) return 'home';
    if (/^(upcoming|deadlines|assignments)/.test(word)) return 'upcoming';
    return 'done';
  }
  const TO_LIST_RE = new RegExp('\\s*\\b(?:to|into|onto|on|in|over to|under|in to|on to|back to|back into|back on)\\s+(?:the\\s+|my\\s+)?' + LIST_WORD + '(?:\\s+(?:page|tab|list|section|column))?\\b');
  const FROM_LIST_RE = new RegExp('\\s*\\b(?:from|off(?:\\s+of)?|out\\s+of|in|on|under|that\'?s?\\s+(?:in|on))\\s+(?:the\\s+|my\\s+)?' + LIST_WORD + '(?:\\s+(?:page|tab|list|section|column))?\\b');

  const BARE_LIST_END_RE = new RegExp('\\s+(?:the\\s+|my\\s+)?(home|upcoming|done|to do list)\\s+(?:page|tab|list|section)$|\\s+(?:the\\s+|my\\s+)?(to do list)$');

  /** Pulls "to upcoming" / "from done" out of a phrase. */
  function takeList(text, re) {
    const m = re.exec(text);
    if (!m) {
      if (re === TO_LIST_RE) {
        const end = BARE_LIST_END_RE.exec(text);   // "… home page" with the "to" lost
        if (end) return { text: text.slice(0, end.index).trim(), list: listOf(end[1] || end[2]) };
      }
      return { text, list: null };
    }
    return { text: (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim(), list: listOf(m[1]) };
  }

  const PRONOUN_RE = /^(?:it|that|this|them|those|these|that one|this one|the last one|the one i just added|what i just added|the last thing|the last item|both|both of them|all of them|that item|that task|that to ?do)$/;

  function candidatesFor(ctx, lists, { labels = false } = {}) {
    return entities(ctx).filter((e) => lists.includes(e.list) && (labels || !e.label));
  }

  /** The thing(s) a phrase names, limited to some lists. Handles "it"/"that" (what the last command touched). */
  function resolve(phrase, ctx, lists, opts = {}) {
    const p = phrase.replace(/\s+/g, ' ').trim();
    if (ctx.only) {
      // You picked this one from a list of matches.
      const chosen = entityOf(ctx, ctx.only);
      return chosen ? { found: [chosen], score: 1 } : { missing: true };
    }
    if (!p || PRONOUN_RE.test(p)) {
      const last = (ctx.last || []).map((ref) => entityOf(ctx, ref)).filter(Boolean);
      const mapped = [];
      for (const e of last) {
        let target = e;
        if (!lists.includes(e.list) && e.twin) target = entityOf(ctx, e.twin) || e;
        if (lists.includes(target.list) && !mapped.includes(target)) mapped.push(target);
      }
      if (mapped.length) return { found: mapped, pronoun: true };
      return { missing: true, pronoun: true };
    }
    const all = /^(?:all|every|both)\b/.test(p);
    const cleaned = p.replace(/^(?:all|every|both)\s+(?:of\s+)?(?:the\s+|my\s+)?/, '');
    if (all) return lookUp(cleaned, candidatesFor(ctx, lists, opts), ctx, { many: true });
    return lookUpSeveral(cleaned, candidatesFor(ctx, lists, opts), ctx);
  }

  /** Several things fit: the app shows them, and runs the command again with the one you tap (ctx.only). */
  function pick(prompt, choices) {
    return { op: 'pick', prompt, choices: choices.map((e) => ({ ref: e.ref, label: label(e) })) };
  }

  function label(e) {
    const parts = [e.text.trim()];
    if (e.course && !tokens(e.text).includes(departmentOf(e.course).toLowerCase())) parts.push(e.course);
    parts.push(e.list === 'home' ? (e.checked ? 'Home (checked)' : 'Home') : LIST_NAME[e.list]);
    return parts.join(' · ');
  }

  function notFound(phrase, where, near) {
    const place = where ? ' in ' + where.map((l) => LIST_NAME[l]).join(' or ') : '';
    let say = 'Couldn’t find ' + quoted(phrase || 'that') + place + '.';
    if (near && near.length) say += ' Closest: ' + near.slice(0, 2).map(nameOf).join(', ') + '.';
    return { op: 'none', say };
  }

  // ---------- The commands ----------

  const DONE_WORDS = '(?:done|complete|completed|finished|checked off|checked|crossed off|taken care of|handled|submitted|turned in)';
  const UNDONE_WORDS = '(?:not done|undone|incomplete|unfinished|not finished|not complete|not completed|open|to do|todo|unchecked|not checked)';
  const ADD_VERBS = '(?:add|create|make|new|put|schedule|log|record|insert|include|write down|write|jot down|jot|note down|note|enter|save|set up|throw in)';

  function understand(clauseText, ctx) {
    ctx = ctx || {};
    const now = new Date(ctx.now || Date.now());
    let s = normalize(clauseText);
    // Fillers around the command itself.
    s = s.replace(/^(?:(?:ok(?:ay)?|hey|hi|um+|uh+|so|and|also|now|then|next|alright|all right|please|yeah|yes|actually|oh|well|deadlines?|jarvis|siri)[,\s]+)+/, '')
      .replace(/^(?:can you|could you|would you|will you|i want you to|i'd like you to|i need you to|i want to|i'd like to|let's|lets|go ahead and|please|just)\s+/, '')
      .replace(/^(?:can you|could you|would you|please|just)\s+/, '')
      .replace(/^(?:i need to|i have to|i want to|i wanna|i gotta|i'd like to|i would like to|i'm going to|im going to|i'm gonna|gonna|you can|you should|let me)\s+(?=(?:add|ad|create|move|delete|remove|mark|check|uncheck|put|send|rename|change|push|reschedule|clear|cross|set|take|get rid of|drop|erase|schedule|show|go to|bring|restore|postpone|extend|delay|cancel)\b)/, '')
      .replace(/^(?:hey|ok|okay)\s+(?:deadlines?|jarvis|siri)\b[,\s]*/, '')
      .replace(/^(?:ad|at|had|ed|odd)\s+(?!\d|noon|midnight|night|the end|end\b|some point)/, 'add ')
      .replace(/[,\s]+(?:please|thanks|thank you|for me|real quick|now)$/, '')
      .replace(/[,\s]+(?:please|thanks|thank you|for me)$/, '')
      .replace(/\s*,\s*/g, ', ').replace(/(?:,\s*)+$/, '').replace(/^,\s*/, '').replace(/\s+/g, ' ').trim();
    if (!s) return { actions: [{ op: 'none', say: 'Didn’t catch anything.' }] };
    s = fixSounds(s, ctx);

    // Undo.
    if (/^(?:undo|undo (?:that|it|the last (?:one|thing|change)|last)|never ?mind|scratch that|take (?:that|it) back|cancel that|revert(?: that)?|go back|oops|whoops|my bad|wait no|no undo that)$/.test(s)) {
      return { actions: [{ op: 'undo' }] };
    }

    // Switching pages.
    let m = new RegExp('^(?:show|open|go to|switch to|take me to|view|bring up|pull up|see)(?: me)?(?: the| my)? ' + LIST_WORD + '(?: page| tab| list| stuff| items)?$').exec(s);
    if (m) return { actions: [{ op: 'show', tab: listOf(m[1]) }] };

    // Questions: what's due when, what's left at home.
    const question = answerQuestion(s, ctx, now);
    if (question) return { actions: [question] };

    // Clearing Done / checked to-dos.
    const DONE_TAIL = '(?: (?:of|in|from|on|out of))?(?: the| my)? (?:done|finished|completed)(?: items| list| tab| page| stuff| ones| assignments| things| section)?$';
    if (new RegExp('^(?:clear|empty|wipe|clean up|clean out)(?: out)?(?: all| everything| every item)?' + DONE_TAIL).test(s)
        || new RegExp('^(?:delete|remove|erase|trash|get rid of|toss)(?: all| everything| every item| all items| all the items| all the stuff| all of it)' + DONE_TAIL).test(s)
        || /^(?:clear|delete|remove|erase|wipe|empty|trash) (?:all |everything |all the |all of the |all my )(?:done|finished|completed|checked off) (?:items|assignments|stuff|ones|things|tasks)$/.test(s)
        || /^clear (?:finished|done)(?: items)?$/.test(s)) {
      const count = (ctx.assignments || []).filter((a) => a.done).length;
      if (!count) return { actions: [{ op: 'none', say: 'Done is already empty.' }] };
      return { actions: [{ op: 'clearDone', say: 'Cleared Done (' + count + ' item' + (count === 1 ? '' : 's') + ').' }] };
    }
    if (/^(?:clear|delete|remove|erase|get rid of|clean up)(?: all)?(?: of)?(?: the| my)? (?:checked|checked off|crossed off|ticked|finished|done|completed) (?:to dos?|todos?|to-dos?|items|lines|things|tasks)(?: (?:from|on|in) (?:the |my )?home(?: page)?)?$/.test(s)) {
      const count = (ctx.lines || []).filter((l) => l.kind === 'todo' && l.checked).length;
      if (!count) return { actions: [{ op: 'none', say: 'No checked to-dos on Home.' }] };
      return { actions: [{ op: 'clearChecked', say: 'Removed ' + count + ' checked to-do' + (count === 1 ? '' : 's') + ' from Home.' }] };
    }

    for (const rule of [ruleRename, ruleCourseChange, ruleDue, ruleUndone, ruleDone, ruleDelete, ruleMove, ruleAdd, ruleVerbless]) {
      const result = rule(s, ctx, now);
      if (result) return result;
    }
    return { actions: [{ op: 'none', say: 'Didn’t catch a command in ' + quoted(clauseText) + '. Try “add pset 3 for COS 324 due Friday” or “move study for COS to done”.' }] };
  }

  // "rename X to Y", "change the name of X to Y", "change X to Y" (when Y isn't a date, a list or a class).
  function ruleRename(s, ctx, now) {
    let m = /^(?:rename|retitle|re-name)\s+(.+?)\s+(?:to|as|into)\s+(.+)$/.exec(s)
      || /^(?:change|edit|update|set|fix)\s+(?:the\s+)?(?:name|title|wording|text)\s+(?:of|for|on)\s+(.+?)\s+to\s+(.+)$/.exec(s);
    let soft = false;
    if (!m) {
      m = /^(?:change|edit|update|fix)\s+(.+?)\s+(?:to say|so it says|to read)\s+(.+)$/.exec(s);
    }
    if (!m) {
      m = /^(?:change|edit|update)\s+(.+?)\s+to\s+(.+)$/.exec(s);
      soft = true;
    }
    if (!m) return null;
    const newName = m[2].trim();
    if (soft) {
      const when = parseWhen(newName, now);
      if (when.due && removeSpans(newName, when.spans).replace(/\b(?:due|the|on|at|by)\b/g, '').trim().length < 3) return null;
      if (new RegExp('^(?:the\\s+|my\\s+)?' + LIST_WORD + '(?:\\s+(?:page|tab|list))?$').test(newName)) return null;
      if (findCourse(newName, ctx, { allowBare: false }) && newName.split(' ').length <= 3) return null;
    }
    const where = takeList(m[1], FROM_LIST_RE);
    const lists = where.list ? [where.list] : ['upcoming', 'home', 'done'];
    const result = resolve(where.text, ctx, lists, { labels: true });
    const title = capitalize(cleanTitle(originalWords(newName)));
    if (!title) return null;
    if (result.choices) return { actions: [pick('Rename which one?', result.choices)] };
    if (!result.found) return { actions: [notFound(where.text, where.list ? [where.list] : null, result.near)] };
    const e = result.found[0];
    return { actions: [{ op: 'rename', ref: e.ref, title, say: 'Renamed ' + nameOf(e) + ' to ' + quoted(title) + '.' }] };
  }

  // "change the class of X to MAT 202", "put X under COS 324", "X is for ORF 309".
  function ruleCourseChange(s, ctx) {
    let m = /^(?:change|set|update|switch|make)\s+(?:the\s+)?(?:class|course|subject)\s+(?:of|for|on)\s+(.+?)\s+to\s+(.+)$/.exec(s)
      || /^(?:move|put|file|switch|change|make)\s+(.+?)\s+(?:to|under|into|in)\s+(?:the\s+)?(?:class|course)\s+(.+)$/.exec(s)
      || /^(?:change|set|update|switch|fix)\s+(.+?)'s\s+(?:class|course|subject)\s+to\s+(.+)$/.exec(s);
    let strict = false;
    if (!m) {
      m = /^(?:move|put|file|switch|change)\s+(.+?)\s+(?:to|under|into)\s+([a-z]{3} \d{3}[a-z]?)$/.exec(s);
      strict = true;
    }
    if (!m) return null;
    const said = findCourse(m[2], ctx);
    if (!said) return strict ? null : { actions: [{ op: 'none', say: 'Which class? Say it like “COS 324”.' }] };
    const where = takeList(m[1], FROM_LIST_RE);
    const result = resolve(where.text, ctx, where.list ? [where.list] : ['upcoming', 'done']);
    const course = said.course.toUpperCase() === said.course ? said.course : said.course.toUpperCase();
    if (result.choices) return { actions: [pick('Change the class of which one?', result.choices)] };
    if (!result.found) return strict ? null : { actions: [notFound(where.text, ['upcoming', 'done'], result.near)] };
    return { actions: [{ op: 'course', refs: result.found.map((e) => e.ref), course, say: 'Set the class of ' + result.found.map(nameOf).join(', ') + ' to ' + course + '.' }] };
  }

  // Due dates: "move pset 12 to friday", "push pset 12 back two days", "change the due date of X to dec 9 at 5pm",
  // "X is now due friday", "X got pushed to next week".
  function ruleDue(s, ctx, now) {
    let target = null, tail = null, shift = 0;
    let m = /^(?:change|set|update|make|move|push|fix)\s+(?:the\s+)?(?:due date|deadline|due time|date|time|due)\s+(?:of|for|on)\s+(.+?)\s+(?:to|for|until|till|on)\s+(.+)$/.exec(s);
    if (m) { target = m[1]; tail = m[2]; }
    if (!m) {
      const t = /^(?:take|remove|clear|delete|drop|get rid of|erase)\s+(?:the\s+)?(?:due\s+)?(?:date|deadline|due date)\s+(?:off(?:\s+of)?|from|on|for|of)\s+(.+)$/.exec(s)
        || /^(?:make|set|mark)\s+(.+?)\s+(?:undated|have no (?:due )?date|with no (?:due )?date|without a (?:due )?date|no (?:due )?date)$/.exec(s)
        || /^(.+?)\s+(?:has|have)\s+no\s+(?:due\s+)?date(?:\s+(?:anymore|now))?$/.exec(s);
      if (t) { m = t; target = t[1]; tail = 'no date'; }
    }
    if (!m) {
      m = /^(.+?)\s+(?:is\s+now\s+due|is\s+due\s+now|now\s+due|was\s+moved\s+to|got\s+moved\s+to|got\s+pushed\s+(?:back\s+)?to|was\s+pushed\s+(?:back\s+)?to|has\s+been\s+(?:moved|pushed|extended|postponed|changed)\s+to|got\s+extended\s+to|was\s+extended\s+to|is\s+postponed\s+to|got\s+postponed\s+to|was\s+changed\s+to|got\s+changed\s+to|moved\s+to|pushed\s+(?:back\s+)?to|got\s+delayed\s+to|is\s+delayed\s+to|was\s+delayed\s+to|delayed\s+to|postponed\s+to|is\s+moved\s+to|changed\s+to)\s+(.+?)(?:\s+(?:now|instead))?$/.exec(s);
      if (m) { target = m[1]; tail = m[2]; }
    }
    if (!m) {
      // "make pset 12 due friday", "have the essay due monday instead"
      const t = /^(?:make|set|have|mark)\s+(.+?)\s+(?:be\s+)?due\s+(.+?)(?:\s+(?:now|instead))?$/.exec(s);
      if (t) {
        const known = resolve(t[1], ctx, ['upcoming', 'home', 'done']);
        if (known.found || known.choices) { m = t; target = t[1]; tail = t[2]; }
      }
    }
    if (!m) {
      // "X is due friday (now/instead)": a change if X is already in Upcoming; otherwise it's a new assignment.
      const t = /^(.+?)\s+is\s+(?:actually\s+)?due\s+(.+?)(\s+(?:now|instead))?$/.exec(s);
      if (t) {
        const known = resolve(t[1], ctx, ['upcoming']);
        if (t[3] || (known.found && (known.score || 0) >= 0.85)) { m = t; target = t[1]; tail = t[2]; }
      }
    }
    if (!m) {
      m = /^(?:push|move|bump|shift|delay|postpone|extend)\s+(.+?)\s+(?:back\s+|out\s+|forward\s+|up\s+|ahead\s+)?(?:by\s+)?(\d{1,2}|a|an|one|a\s+couple(?:\s+of)?)\s+(days?|weeks?|hours?)(?:\s+(later|back|earlier|sooner|forward|ahead))?$/.exec(s);
      if (m) {
        const n = /^\d+$/.test(m[2]) ? Number(m[2]) : /couple/.test(m[2]) ? 2 : 1;
        const unit = m[3].startsWith('week') ? 7 * 86400 : m[3].startsWith('day') ? 86400 : 3600;
        const earlier = /\b(?:up|earlier|sooner)\b/.test(s.slice(m.index)) && !/\bback\b/.test(s);
        shift = (earlier ? -1 : 1) * n * unit;
        target = m[1];
      }
    }
    if (!m) {
      m = /^(?:move|push|reschedule|postpone|delay|bump|shift|extend|change|switch|set|make)\s+(.+?)\s+(?:to|until|till|for|on|back to|out to)\s+(.+)$/.exec(s);
      if (m) {
        // Only when what follows is a date (not "done", "home" or a class).
        if (new RegExp('^(?:the\\s+|my\\s+)?' + LIST_WORD).test(m[2])) return null;
        const when = parseWhen(m[2], now);
        const leftover = removeSpans(m[2], when.spans).replace(/\b(?:due|the|on|at|by|instead|now|and|of)\b/g, '').trim();
        if (!when.due || leftover.length > 2) return null;
        target = m[1];
        tail = m[2];
      }
    }
    if (!m || !target) return null;
    const where = takeList(target, FROM_LIST_RE);
    const lists = where.list ? [where.list] : ['upcoming', 'home', 'done'];
    const result = resolve(where.text, ctx, lists);
    let due = null;
    let keepTime = false;
    if (tail != null) {
      const when = parseWhen(tail, now);
      if (when.noDate) due = 'none';
      else if (!when.due) return { actions: [{ op: 'none', say: 'Didn’t catch the new date in ' + quoted(tail) + '.' }] };
      else { due = Math.round(when.due.getTime() / 1000); keepTime = !when.hasTime; }
    }
    if (result.choices) return { actions: [pick('Change the date of which one?', result.choices)] };
    if (!result.found) return { actions: [notFound(where.text, where.list ? [where.list] : null, result.near)] };
    return { actions: result.found.map((e) => dueAction(e, due, shift, ctx, keepTime)) };
  }

  function dueAction(e, due, shift, ctx, keepTime = false) {
    if (e.ref.type === 'b') {
      // A Home line with a date becomes an assignment in Upcoming.
      const when = due === 'none' ? null : due;
      return { op: 'toUpcoming', refs: [e.ref], due: when, say: 'Moved ' + nameOf(e) + ' to Upcoming' + (when ? ', due ' + describeDue(when, ctx.now) : '') + '.' };
    }
    let newDue = due;
    if (keepTime && typeof due === 'number' && e.due != null) {
      const old = new Date(e.due * 1000);
      const day = new Date(due * 1000);
      day.setHours(old.getHours(), old.getMinutes(), 0, 0);
      newDue = Math.round(day.getTime() / 1000);
    }
    if (shift) {
      if (e.due == null) return { op: 'none', say: nameOf(e) + ' has no date to move.' };
      newDue = e.due + shift;
    }
    if (newDue === 'none') return { op: 'due', refs: [e.ref], due: null, say: 'Took the date off ' + nameOf(e) + '.' };
    return { op: 'due', refs: [e.ref], due: newDue, say: nameOf(e) + ' is now due ' + describeDue(newDue, ctx.now) + '.' };
  }

  // Back out of Done: "uncheck X", "mark X as not done", "move X back to upcoming", "X isn't done".
  function ruleUndone(s, ctx) {
    let m = /^(?:uncheck|un check|un-check|untick|un tick|uncross|unmark|un mark|un-mark|reopen|re open|restore|unfinish|un-finish|undo)\s+(.+)$/.exec(s);
    if (m && /^(?:that|it|the last (?:one|thing|change)|last)$/.test(m[1]) && /^undo/.test(s)) m = null;
    if (!m) m = new RegExp('^(?:mark|set|make|put)\\s+(.+?)\\s+(?:as\\s+)?' + UNDONE_WORDS + '(?:\\s+again)?$').exec(s);
    if (!m) m = /^(?:move|put|send|bring|take|drag)\s+(.+?)\s+back(?:\s+(?:to|into|on|in)\s+(?:the\s+|my\s+)?(?:upcoming|home|list|to ?do list)(?:\s+(?:page|tab|list))?)?$/.exec(s);
    if (!m) m = /^(?:bring back|put back|move back|undo checking|undo check(?:ing)? off)\s+(.+)$/.exec(s);
    if (!m) m = /^(.+?)\s+(?:isn't|is not|isnt|wasn't|wasnt|was not|is no longer|aren't|arent|are not)\s+(?:actually\s+|really\s+)?(?:done|finished|complete|completed)(?:\s+yet)?$/.exec(s);
    if (!m) m = /^i\s+(?:didn't|didnt|did not|haven't|havent|have not|never|still have(?:n't| not)?)\s+(?:actually\s+|really\s+|even\s+)?(?:finish|finished|complete|completed|do|done|submit|submitted|turned in|turn in)\s+(.+)$/.exec(s);
    if (!m) {
      // "move X from done to upcoming"
      const t = /^(?:move|put|send|bring|drag)\s+(.+?)\s+(?:from|out of)\s+(?:the\s+|my\s+)?(?:done|finished|completed)(?:\s+(?:list|tab|page))?\s+(?:to|into|back to)\s+(?:the\s+|my\s+)?(upcoming|home)(?:\s+(?:list|tab|page))?$/.exec(s);
      if (t) m = [t[0], t[1]];
    }
    if (!m) return null;
    const where = takeList(m[1], FROM_LIST_RE);
    const lists = where.list ? [where.list] : ['done', 'home'];
    const all = resolve(where.text, ctx, lists);
    const result = all.found ? { found: all.found.filter((e) => e.list === 'done' || (e.list === 'home' && e.checked)) } : all;
    if (all.found && !result.found.length) {
      return { actions: [{ op: 'none', say: all.found.map(nameOf).join(', ') + (all.found.length === 1 ? ' isn’t' : ' aren’t') + ' checked off.' }] };
    }
    if (result.choices) return { actions: [pick('Un-check which one?', result.choices.filter((e) => e.list === 'done' || e.checked))] };
    if (!result.found) return { actions: [notFound(where.text, ['done'], result.near)] };
    return { actions: [{ op: 'uncheck', refs: result.found.map((e) => e.ref), say: uncheckSay(result.found, ctx) }] };
  }

  function uncheckSay(found, ctx) {
    return found.map((e) => {
      const homeTwin = e.list === 'home' || (e.twin && e.twin.type === 'b');
      const backTo = homeTwin ? (e.item && e.item.fromHome ? 'Home' : 'Home and Upcoming') : 'Upcoming';
      return 'Moved ' + nameOf(e) + ' back to ' + backTo + '.';
    }).join(' ');
  }

  // Check things off: "move study for cos to done", "mark X as done", "I finished X", "X is done", "check off X".
  function ruleDone(s, ctx) {
    let m = /^(?:check(?:ed)? off|check|tick(?:ed)? off|tick|cross(?:ed)? off|cross(?:ed)? out|cross|strike(?:\s+(?:through|out|off))?|strikethrough|complete|completed|finish|finished|knock(?:ed)? out|wrap(?:ped)? up|submit|submitted|turn(?:ed)? in|close out|close)\s+(.+)$/.exec(s);
    if (m && /^(?:a|an|new)\b/.test(m[1])) m = null;
    if (!m) m = /^(?:mark|tick|check|cross|scratch)\s+off\s+(.+)$/.exec(s);
    if (!m) m = /^(?:check|tick|cross|mark|scratch)\s+(.+?)\s+off(?:\s+(?:the|my)\s+list)?$/.exec(s);
    if (!m) m = /^(?:got|get|have|had)\s+(.+?)\s+(?:done|finished|submitted|turned in)$/.exec(s);
    if (!m) m = new RegExp('^(?:mark|set|make|put)\\s+(.+?)\\s+(?:as\\s+|to\\s+)?' + DONE_WORDS + '$').exec(s);
    if (!m) m = /^(?:i(?:'m| am)?\s+(?:all\s+)?(?:done|finished)\s+with|done\s+with|finished\s+with|i\s+(?:just\s+)?(?:finished|completed|did|submitted|turned in)|i(?:'ve| have)\s+(?:just\s+)?(?:finished|completed|done|submitted|turned in))\s+(.+)$/.exec(s);
    if (!m) m = new RegExp("^(.+?)\\s+(?:is|are|was|were|has been|have been|got|is all|'s)\\s+" + DONE_WORDS + '$').exec(s);
    if (!m) {
      const t = new RegExp('^(?:move|put|send|drag|switch|throw|add|transfer|take|shift|bring|mark|set)\\s+(.+?)' + TO_LIST_RE.source + '$').exec(s);
      if (t && listOf(t[2]) === 'done') m = [t[0], t[1]];
    }
    if (!m) {
      const t = new RegExp('^(.+?)\\s+(?:to|into)\\s+(?:the\\s+)?(?:done|finished|completed)(?:\\s+(?:list|tab|page))?$').exec(s);
      if (t) m = t;
    }
    if (!m) return null;
    const where = takeList(m[1], FROM_LIST_RE);
    const lists = where.list ? [where.list] : ['home', 'upcoming', 'done'];
    const all = resolve(where.text, ctx, lists);
    if (!all.found && !all.choices && /^(?:finish|complete|submit|turn in|wrap up)\b/.test(s) && parseWhen(where.text, new Date(ctx.now || Date.now())).due) {
      return null;   // "finish the essay by friday": something to add, not to check off
    }
    if (all.choices) {
      const open = all.choices.filter((e) => !(e.list === 'done' || (e.list === 'home' && e.checked)));
      if (open.length === 1) return { actions: [checkAction([open[0]], ctx)] };
      return { actions: [pick('Check off which one?', open.length ? open : all.choices)] };
    }
    if (!all.found) return { actions: [notFound(where.text, where.list ? [where.list] : null, all.near)] };
    const open = all.found.filter((e) => !(e.list === 'done' || (e.list === 'home' && e.checked)));
    if (!open.length) return { actions: [{ op: 'none', say: all.found.map(nameOf).join(', ') + (all.found.length === 1 ? ' is' : ' are') + ' already done.' }] };
    return { actions: [checkAction(open, ctx)] };
  }

  function checkAction(found, ctx) {
    const say = found.map((e) => (e.list === 'home'
      ? 'Checked off ' + nameOf(e) + ' (crossed out on Home, now in Done).'
      : 'Checked off ' + nameOf(e) + ' (moved to Done).')).join(' ');
    return { op: 'check', refs: found.map((e) => e.ref), say };
  }

  // Delete: "delete X", "remove X from done", "get rid of X", "the quiz is cancelled", "delete it from done".
  function ruleDelete(s, ctx) {
    let m = /^(?:delete|remove|erase|get rid of|trash|toss|drop|cancel|scrap|scratch|clear|take off|take out|throw away|throw out|kill|ditch|nuke|forget about|forget)\s+(.+)$/.exec(s);
    if (!m) m = /^(?:take|cross)\s+(.+?)\s+(?:off|out of)\s+(?:the\s+|my\s+)?(home|upcoming|done|list|to ?do list)(?:\s+(?:page|tab|list))?$/.exec(s);
    if (!m) m = /^(.+?)\s+(?:is|was|got|has been)\s+(?:cancelled|canceled|called off|dropped|scrapped|removed)$/.exec(s);
    if (!m) {
      const t = /^(?:delete|remove|erase|clear)(?:\s+it)?\s+(?:from|off|out of)\s+(?:the\s+|my\s+)?(home|upcoming|done|finished|completed)(?:\s+(?:page|tab|list))?$/.exec(s);
      if (t) m = [t[0], 'it from ' + t[1]];
    }
    if (!m) return null;
    let phrase = m[1];
    let where = takeList(phrase, FROM_LIST_RE);
    if (m[2] && !where.list) where = { text: phrase, list: listOf(m[2]) === 'home' || /list/.test(m[2]) ? 'home' : listOf(m[2]) };
    const lists = where.list ? [where.list] : ['home', 'upcoming', 'done'];
    const result = resolve(where.text, ctx, lists, { labels: true });
    if (result.choices) return { actions: [pick('Delete which one?', result.choices)] };
    if (!result.found) return { actions: [notFound(where.text, where.list ? [where.list] : null, result.near)] };
    // A checked Home to-do also in Done: deleting it from Done (or without saying where) deletes both.
    const refs = [];
    const names = [];
    for (const e of result.found) {
      let target = e;
      if (where.list !== 'home' && e.list === 'home' && e.twin) target = entityOf(ctx, e.twin) || e;
      refs.push(target.ref);
      names.push(nameOf(e));
    }
    const place = where.list ? ' from ' + LIST_NAME[where.list] : '';
    const also = result.found.some((e) => (where.list === 'done' || !where.list) && (e.twin || (e.list === 'home' && e.twin))) && where.list !== 'home'
      ? ' (and from Home)' : '';
    return { actions: [{ op: 'delete', refs, say: 'Deleted ' + names.join(', ') + place + also + '.' }] };
  }

  // Move between pages: "move call mom to upcoming (due friday)", "move pset 12 to home", "send X to my to-do list".
  function ruleMove(s, ctx, now) {
    const m = new RegExp('^(move|send|put|switch|transfer|push|drag|take|shift|bring|throw|copy)\\s+(.+?)' + TO_LIST_RE.source + '(?:\\s+(.+))?$').exec(s);
    if (!m) return null;
    const addLike = /^(?:put|throw|copy)$/.test(m[1]);
    m.splice(1, 1);
    const to = listOf(m[2]);
    if (to === 'done') return null;
    const extra = (m[3] || '').trim();
    const where = takeList(m[1], FROM_LIST_RE);
    if (to === 'upcoming') {
      const result = resolve(where.text, ctx, where.list ? [where.list] : ['home', 'done']);
      let due;
      if (extra) {
        const when = parseWhen(extra, now);
        if (when.due) due = Math.round(when.due.getTime() / 1000);
      }
      if (result.choices) return { actions: [pick('Move which one to Upcoming?', result.choices)] };
      if (!result.found) {
        const already = resolve(where.text, ctx, ['upcoming']);
        if (already.found) {
          if (due) return { actions: already.found.map((e) => dueAction(e, due, 0, ctx)) };
          return { actions: [{ op: 'none', say: already.found.map(nameOf).join(', ') + ' is already in Upcoming.' }] };
        }
        if (addLike) return null;
        return { actions: [notFound(where.text, ['home', 'done'], result.near)] };
      }
      const actions = [];
      const home = result.found.filter((e) => e.list === 'home');
      const done = result.found.filter((e) => e.list === 'done');
      if (home.length) {
        actions.push({ op: 'toUpcoming', refs: home.map((e) => e.ref), due,
          say: 'Moved ' + home.map(nameOf).join(', ') + ' to Upcoming' + (due ? ', due ' + describeDue(due, ctx.now) : '') + '.' });
      }
      if (done.length) actions.push({ op: 'uncheck', refs: done.map((e) => e.ref), say: uncheckSay(done, ctx) });
      if (due && done.length) for (const e of done) actions.push(dueAction(e, due, 0, ctx));
      return { actions };
    }
    // To Home.
    const result = resolve(where.text, ctx, where.list ? [where.list] : ['upcoming', 'done']);
    if (result.choices) return { actions: [pick('Move which one to Home?', result.choices)] };
    if (!result.found) {
      const onHome = resolve(where.text, ctx, ['home']);
      if (onHome.found) return { actions: [{ op: 'none', say: onHome.found.map(nameOf).join(', ') + ' is already on Home.' }] };
      if (addLike) return null;
      return { actions: [notFound(where.text, ['upcoming', 'done'], result.near)] };
    }
    const after = placeOnHome(extra, result.found[0].course, result.found[0].text, ctx);
    const texts = result.found.map((e) => {
      const underItsClass = after.name && departmentOf(e.course) && sections(ctx).some((sct) => sct.name === after.name && sct.dept === departmentOf(e.course));
      const mentions = e.course && tokens(e.text).includes(departmentOf(e.course).toLowerCase());
      return e.course && !underItsClass && !mentions ? e.text.trim() + ' (' + e.course + ')' : e.text.trim();
    });
    return { actions: [{ op: 'toHome', refs: result.found.map((e) => e.ref), texts, after: after.after,
      say: 'Moved ' + result.found.map(nameOf).join(', ') + ' to Home' + (after.name ? ' under ' + quoted(after.name) : '') + '.' }] };
  }

  // Add: "add pset 12 for mat 202 due 11:59 pm thursday to upcoming", "add study for cos to home",
  // "remind me to email the TA tomorrow", "I have an essay for ENG 101 due friday".
  function ruleAdd(s, ctx, now) {
    const lead = new RegExp('^' + ADD_VERBS + '\\s+(?:to|on|in|into|onto)\\s+(?:the\\s+|my\\s+)?' + LIST_WORD + '(?:\\s+(?:page|tab|list))?\\s*:?\\s+(.+)$').exec(s);
    if (lead) return addItems(lead[2], listOf(lead[1]), null, ctx, now, { bodyHadVerb: true });
    let m = new RegExp('^(?:(?:can you\\s+)?' + ADD_VERBS + ')(?:\\s+(?:a|an|the|another|one more))?(?:\\s+(?:new))?(?:\\s+(assignment|deadline|task|to ?do|todo|item|reminder|line|note|heading|title|bullet|due date))?(?:\\s*:|\\s+(?:called|named|titled|that says|saying|for|to))?\\s+(.+)$').exec(s);
    let kind = null, body = null, verbList = null;
    if (m) {
      body = m[2];
      const noun = m[1] || '';
      if (/heading|title/.test(noun)) kind = 'heading';
      else if (/note|line/.test(noun)) kind = 'text';
      else if (/bullet/.test(noun)) kind = 'bullet';
      else if (/assignment|deadline|due date/.test(noun)) verbList = 'upcoming';
      else if (/to ?do|todo|task|item|reminder/.test(noun)) kind = 'todo';
      // "add to upcoming: pset 3 ..." / "add to home study for cos"
      const lead = new RegExp('^(?:to|on|in|into)\\s+(?:the\\s+|my\\s+)?' + LIST_WORD + '(?:\\s+(?:page|tab|list))?\\s*:?\\s+(.+)$').exec(body);
      if (lead) { verbList = listOf(lead[1]); body = lead[2]; }
    } else {
      m = /^(?:remind me to|remember to|i (?:need|have|got) to|i've got to|ive got to|i gotta|i should|don't forget to|dont forget to|make sure (?:i|to)|note to self|todo|to do)\s*:?\s+(.+)$/.exec(s);
      if (m) { body = m[1]; kind = 'todo'; }
    }
    if (!m) {
      m = /^(?:i have|i've got|ive got|i got|there's|there is|we have|we've got|i owe)\s+(?:a|an|another|the)\s+(.+)$/.exec(s);
      if (m && (parseWhen(m[1], now).due || findCourse(m[1], ctx, { allowBare: false }) || ASSIGNMENT_WORD.test(m[1]))) { body = m[1]; verbList = 'upcoming'; }
      else m = null;
    }
    if (!m || !body) return null;

    // "add X to done" when X is already on a list means checking it off; "put X on home" when it's in Upcoming means moving it.
    const target = takeList(body, TO_LIST_RE);
    const list = target.list || verbList;
    if (target.list && target.list !== 'upcoming') {
      const existing = resolve(target.text, ctx, ['home', 'upcoming', 'done']);
      if (existing.found && (existing.score || 0) >= 0.85 && existing.found.every((e) => e.list !== target.list)) {
        if (target.list === 'done') return { actions: [checkAction(existing.found, ctx)] };
        if (target.list === 'home') return ruleMove('move ' + target.text + ' to home', ctx, now);
      }
    }
    const noun = (m[1] || '').trim();
    return addItems(target.text, list, kind, ctx, now, { bodyHadVerb: true, fallbackTitle: /assignment|deadline/.test(noun) ? capitalize(noun) : null });
  }

  /** "pset 12", "the cos 324 essay", "midterm": an assignment. "Study for the exam", "midterm review": a to-do. */
  function looksLikeAssignment(body) {
    return /^(?:(?:the|my|a|an|another|next)\s+)?(?:[a-z]{3}\s\d{3}[a-z]?\s+)?(?:pset|problem set|essay|paper|exam|midterm|final|quiz|lab|project|presentation|report|reading response|response paper|memo|proposal|draft|worksheet|assignment|homework|hw|writeup|write up|test)\b(?!\s+(?:review|reviews|prep|study|studying|practice|notes))/.test(body);
  }

  const ASSIGNMENT_WORD = /\b(pset|problem set|homework|hw|essay|paper|exam|midterm|final|quiz|lab|project|presentation|report|reading|response|memo|proposal|draft|worksheet|assignment|deadline|precept|discussion post|writeup|write up|test)\b/;

  /** Verbless: "pset 12 for mat 202 due thursday" (adds), "study for cos done" (checks off). */
  function ruleVerbless(s, ctx, now) {
    const done = new RegExp('^(.+?)\\s+' + DONE_WORDS + '$').exec(s);
    if (done) {
      const r = resolve(done[1], ctx, ['home', 'upcoming']);
      if (r.found && (r.score || 1) >= STRONG) return { actions: [checkAction(r.found, ctx)] };
    }
    if (/^(?:what|when|where|why|who|how|is|are|do|does|did|can|could|should|would|will)\b/.test(s)) {
      return { actions: [{ op: 'none', say: 'I can add, check off, move, change dates, rename and delete. Try “add pset 3 for COS 324 due Friday”.' }] };
    }
    const target = takeList(s, TO_LIST_RE);
    const when = parseWhen(target.text, now);
    if (!target.list && !when.due && !findCourse(target.text, ctx, { allowBare: false }) && !ASSIGNMENT_WORD.test(target.text)) {
      return { actions: [{ op: 'none', say: 'Didn’t catch a command in ' + quoted(s) + '. Start with “add”, “move”, “check off” or “delete”.' }] };
    }
    return addItems(target.text, target.list, null, ctx, now, { bodyHadVerb: false });
  }

  /** One or more new items from what you said. */
  function addItems(body, list, kind, ctx, now, { bodyHadVerb, fallbackTitle = null }) {
    // Two assignments in one breath: "pset 3 for cos 324 due friday and the essay for eng 101 due monday".
    const parts = body.split(/\s*(?:,\s*and\s+|\s+and\s+(?:also\s+)?|,\s*|\s+plus\s+|\s+also\s+)(?=(?:(?:a|an|the|my)\s+)?\S)/);
    if (parts.length > 1) {
      const complete = parts.map((p) => {
        const when = parseWhen(p, now);
        return (!!when.due || when.noDate) && (!!findCourse(p, ctx, { allowBare: false }) || ASSIGNMENT_WORD.test(p));
      });
      if (complete.every(Boolean)) {
        const actions = [];
        for (const p of parts) actions.push(...addItems(p, list, kind, ctx, now, { bodyHadVerb, fallbackTitle }).actions);
        return { actions };
      }
    }
    // Where it goes on Home: "under COS", "in the general section".
    let section = null;
    const under = /\s*\b(?:under|in|to|into|on)\s+(?:the\s+|my\s+)?(.+?)\s+(?:section|heading|part|category|group|list)\b/.exec(body)
      || /\s*\bunder\s+(?:the\s+|my\s+)?(.+)$/.exec(body);
    if (under) {
      const name = under[1].trim();
      const found = findSection(name, ctx);
      if (found) { section = found; body = (body.slice(0, under.index) + ' ' + body.slice(under.index + under[0].length)).replace(/\s+/g, ' ').trim(); if (!list) list = 'home'; }
    }
    const when = parseWhen(body, now);
    const course = findCourse(body, ctx);
    if (!list) {
      if (kind === 'heading' || kind === 'text' || kind === 'bullet') list = 'home';
      else if (when.due) list = 'upcoming';
      else if (course && !course.bare && (ASSIGNMENT_WORD.test(body) || !bodyHadVerb)) list = 'upcoming';
      else if (kind !== 'todo' && looksLikeAssignment(body)) list = 'upcoming';
      else if (ctx.tab === 'upcoming' && kind !== 'todo') list = 'upcoming';
      else list = 'home';
    }
    if (list === 'home') return { actions: [homeLineAction(body, kind || 'todo', section, course, ctx)] };

    // An assignment, the way the Add box reads it: class and date come out of the title.
    const spans = [...when.spans];
    if (course && !course.bare) spans.push(course.span);
    let rest = removeSpans(body, spans);
    let title = cleanTitle(originalWords(rest));
    let theCourse = course ? course.course : '';
    if (course && course.bare) {
      // "study for cos": the class is COS (or your one COS class); keep it out of the title if the title still makes sense.
      const without = cleanTitle(originalWords(removeSpans(rest, [spanIn(rest, course)].filter(Boolean))));
      if (without && without.split(' ').length >= 1 && ASSIGNMENT_WORD.test(without)) title = without;
      else title = upperDepartments(title, ctx);
    }
    if (!title) title = fallbackTitle || 'Deadline';
    title = capitalize(title);
    const due = when.due ? Math.round(when.due.getTime() / 1000) : null;
    const done = list === 'done';
    let say;
    if (done) say = 'Added ' + quoted(title) + (theCourse ? ' · ' + theCourse : '') + ' to Done.';
    else if (when.noDate) say = 'Added ' + quoted(title) + (theCourse ? ' · ' + theCourse : '') + ' to Upcoming, with no date.';
    else if (due) say = 'Added ' + quoted(title) + (theCourse ? ' · ' + theCourse : '') + ' · due ' + describeDue(due, ctx.now) + '.';
    else say = 'Added ' + quoted(title) + (theCourse ? ' · ' + theCourse : '') + ' · no date heard, so due tomorrow at 11:59 PM (as usual).';
    return { actions: [{ op: 'add', list: done ? 'done' : 'upcoming', title, course: theCourse, due, undated: when.noDate || (done && !due), say }] };
  }

  /** Where the department is said in text ("for cos"), with the little word before it. */
  function spanIn(text, course) {
    const names = deptAliases.filter(([, code]) => code === course.dept).map(([alias]) => escapeRE(alias).replace(/ /g, '\\s+'));
    if (!names.length) return null;
    const m = new RegExp('(?:\\b(?:for|in|from|of)\\s+)?\\b(?:' + names.join('|') + ')\\b').exec(text);
    return m ? [m.index, m.index + m[0].length] : null;
  }

  /** A new Home line: under a matching label ("COS:") if there is one, otherwise at the end of the page. */
  function homeLineAction(body, kind, section, course, ctx) {
    let text = cleanLine(originalWords(body));
    if (looksLikeAssignment(body.toLowerCase())) text = text.replace(/\s+(?:for|in|from|of)\s+(?=[A-Z]{3} \d{3}[A-Z]?\b)/, ' ');
    text = upperDepartments(text, ctx);
    text = capitalize(text);
    if (!text) return { op: 'none', say: 'Didn’t catch what to add.' };
    const place = section ? { after: section.last, name: section.name } : placeOnHome('', course ? course.course : '', text, ctx);
    const existing = (ctx.lines || []).find((l) => (l.text || '').trim().toLowerCase() === text.toLowerCase() && !l.checked);
    if (existing) return { op: 'none', say: quoted(text) + ' is already on Home.' };
    const what = kind === 'heading' ? 'heading ' : kind === 'text' ? 'note ' : '';
    return { op: 'addLine', text, kind, after: place.after,
      say: 'Added ' + what + quoted(text) + ' to Home' + (place.name ? ' under ' + quoted(place.name) : '') + '.' };
  }

  function findSection(name, ctx) {
    const said = canon(name);
    const saidCourse = findCourse(normalize(name), ctx);
    let best = null, bestScore = 0;
    for (const section of sections(ctx)) {
      if (section.kind === 'title') continue;
      const words = canon(section.name);
      let score = 0;
      if (words === said) score = 1;
      else if (words.startsWith(said + ' ') || words.split(' ')[0] === said.split(' ')[0]) score = 0.8;
      else if (saidCourse && section.dept && departmentOf(saidCourse.course) === section.dept) score = 0.85;
      else {
        const s = said.split(' ').filter((w) => !STOP.has(w));
        const w = words.split(' ').filter((x) => !STOP.has(x));
        const hits = s.filter((x) => w.some((y) => wordScore(x, y) >= 0.75)).length;
        score = s.length ? (hits / s.length) * 0.75 : 0;
      }
      if (score > bestScore) { best = section; bestScore = score; }
    }
    return bestScore >= 0.6 ? best : null;
  }

  /** Where a new Home line goes: under the label for its class, else at the end of the page. */
  function placeOnHome(extra, course, text, ctx) {
    if (extra) {
      const m = /^(?:under|in|to|into)\s+(?:the\s+|my\s+)?(.+?)(?:\s+(?:section|heading|part|list))?$/.exec(extra);
      if (m) { const found = findSection(m[1], ctx); if (found) return { after: found.last, name: found.name }; }
    }
    const dept = departmentOf(course) || (findCourse(normalize(text || ''), ctx) || {}).dept || '';
    if (dept) {
      const section = sections(ctx).find((sct) => sct.dept === dept && sct.kind !== 'title');
      if (section) return { after: section.last, name: section.name };
    }
    const filled = (ctx.lines || []).filter((l) => (l.text || '').trim());
    return { after: filled.length ? filled[filled.length - 1].id : null, name: null };
  }

  // ---------- Questions ----------

  function answerQuestion(s, ctx, now) {
    const m = /^(?:what(?:'s| is| do i have| have i got| are)|whats|what all is|tell me what(?:'s| is)|show me what(?:'s| is)|list what(?:'s| is)|do i have anything|is anything|is there anything|anything)\s*(?:else\s+)?(due|coming up|left|on my plate|happening)?\s*(.*)$/.exec(s);
    if (!m) return null;
    const rest = (m[2] || '').trim();
    if (!m[1] && !/\bdue\b|\bhome\b|\bto ?do\b|\bleft\b/.test(rest)) return null;
    if (/\bhome\b|\bto ?do list\b|\bto ?dos\b|\bleft on\b/.test(rest) && !/\bdue\b/.test(rest + (m[1] || ''))) {
      const open = (ctx.lines || []).filter((l) => l.kind === 'todo' && !l.checked && (l.text || '').trim());
      return { op: 'answer', say: open.length ? open.length + ' unchecked to-do' + (open.length === 1 ? '' : 's') + ' on Home.' : 'Nothing left to check off on Home.',
        lines: open.slice(0, 8).map((l) => l.text.trim()) };
    }
    const today = startOfDay(now);
    let from = now, to = null, what = 'coming up';
    const when = parseWhen(rest.replace(/^(?:for|on)\s+/, ''), now);
    if (/\b(?:this|the)\s+week\b/.test(rest)) { to = addDays(weekdayInWeek(today, 'sunday', 0), 1); what = 'this week'; }
    else if (/\bnext\s+week\b/.test(rest)) { from = weekdayInWeek(today, 'monday', 1); to = addDays(from, 7); what = 'next week'; }
    else if (when.due) {
      from = startOfDay(when.due); to = addDays(from, 1);
      what = Math.round((from - today) / 86400000) === 0 ? 'today' : Math.round((from - today) / 86400000) === 1 ? 'tomorrow' : 'on ' + DAY_SHORT[from.getDay()] + ', ' + MONTH_LABEL[from.getMonth()] + ' ' + from.getDate();
      if (what === 'today') from = today;
    } else { to = addDays(today, 7); what = 'in the next week'; }
    const items = (ctx.assignments || []).filter((a) => !a.done && !a.undated && a.due * 1000 >= from.getTime() - (what === 'today' ? 0 : 0) && (!to || a.due * 1000 < to.getTime()))
      .sort((a, b) => a.due - b.due);
    const late = what === 'today' ? (ctx.assignments || []).filter((a) => !a.done && !a.undated && a.due * 1000 < today.getTime()).length : 0;
    return {
      op: 'answer',
      say: (items.length ? items.length + ' due ' + what + '.' : 'Nothing due ' + what + '.') + (late ? ' (' + late + ' overdue.)' : ''),
      lines: items.slice(0, 8).map((a) => (a.course ? a.course + ': ' : '') + a.title + ' — ' + describeDue(a.due, ctx.now)),
    };
  }

  // ---------- Text helpers ----------

  const TITLE_FILLER = new Set(['due', 'do', 'dew', 'by', 'at', 'on', 'before', 'deadline', 'until', 'till', 'for', 'in', 'from', 'of', 'is', 'its', "it's", 'the',
    'and', 'that', 'which', 'a', 'an', 'my', 'new', 'another', 'to', 'with', 'also', 'thats', "that's", 'it', 'called', 'named', 'please', 'one']);

  function cleanTitle(text) {
    const words = text.replace(/["\u201c\u201d]/g, ' ').split(/\s+/).filter(Boolean);
    while (words.length && TITLE_FILLER.has(words[0].toLowerCase().replace(/[,.:;]$/, ''))) words.shift();
    while (words.length && TITLE_FILLER.has(words[words.length - 1].toLowerCase().replace(/[,.:;]$/, ''))) words.pop();
    return words.join(' ').replace(/^[\s\-–—:|•·,;()]+|[\s\-–—:|•·,;()]+$/g, '').replace(/\bpset\b/gi, (w) => (w === 'PSET' ? 'PSET' : 'pset'));
  }

  const LINE_FILLER = new Set(['a', 'an', 'the', 'new', 'another', 'to', 'that', 'please', 'called', 'named', 'saying', 'that says']);
  function cleanLine(text) {
    const words = text.replace(/["\u201c\u201d]/g, ' ').split(/\s+/).filter(Boolean);
    while (words.length && LINE_FILLER.has(words[0].toLowerCase())) words.shift();
    while (words.length && ['to', 'please', 'on', 'in', 'under'].includes(words[words.length - 1].toLowerCase())) words.pop();
    return words.join(' ').replace(/^[\s\-–—:|•·,;]+|[\s\-–—:|•·,;]+$/g, '');
  }

  /** Normalized text is lower case; this puts back the capital letters that matter (class codes, "I", "TA"). */
  function originalWords(text) {
    return text.replace(/\b([a-z]{3}) (\d{3}[a-z]?)\b/g, (m, letters, number) => (NOT_COURSES.has(letters) ? m : letters.toUpperCase() + ' ' + number.toUpperCase()))
      .replace(/\bi\b/g, 'I').replace(/\bi'(m|ve|ll|d)\b/g, "I'$1").replace(/\b(ta|tas|oh|ai|ml|pdf|gpa|pm|am|ece|mae|cee|cbe)\b/g, (w) => w.toUpperCase());
  }

  /** "study for cos" → "study for COS" when you take COS (or have a COS label on Home). */
  function upperDepartments(text, ctx) {
    const depts = sectionDepartments(ctx);
    return text.replace(DEPT_ALIAS_RE, (m) => {
      const found = aliasCode(m.toLowerCase());
      if (!found) return m;
      if (m.length <= 4 && (depts.has(found.code) || !found.risky) && /^[a-z]+$/i.test(m) && m.toUpperCase() === found.code) return found.code;
      return m;
    });
  }

  function capitalize(text) { return text ? text[0].toUpperCase() + text.slice(1) : text; }

  // ---------- Several commands at once ----------

  const VERB_START = "(?:add|create|move|delete|remove|mark|check|uncheck|put|send|finish|complete|rename|change|push|reschedule|clear|cross|undo|set|take|get rid of|drop|erase|schedule|remind me|i finished|i'm done with|show|go to|bring|restore|postpone|extend|delay|cancel)";

  /** "add pset 12 … and then move study for cos to done" → two commands. */
  /** Dots a speech model writes that aren't the end of a sentence: "11:59 p.m. thursday", "C.O.S. 324", "no. 3", "…". */
  function tidySpoken(text) {
    return String(text || '')
      .replace(/\u2026|\.{3,}/g, ' ')
      .replace(/(\d|\s|^)([ap])\.\s?m\.(?=\s|$|[,;:!?)])/gi, '$1$2m')
      .replace(/\b(?:[a-z]\.){2,}/gi, (m) => m.replace(/\./g, ''))
      .replace(/\b(?:no|nr)\.\s*(?=\d)/gi, 'number ');
  }

  function clauses(text) {
    const s = tidySpoken(text).replace(/\s+/g, ' ').trim();
    if (!s) return [];
    const onlyWakeWords = /^(?:(?:hey|hi|ok(?:ay)?|um+|uh+|so|please|deadlines?|jarvis|siri)[\s,]*)+$/i;
    return s
      .split(new RegExp('\\s*(?:[.;!?]+\\s+|,?\\s+and then\\s+|,?\\s+then\\s+|,?\\s+after that\\s+|,?\\s+and also\\s+|,?\\s+also\\s+(?=' + VERB_START + '\\b)|,?\\s+plus\\s+(?=' + VERB_START + '\\b)|,\\s*(?:and\\s+)?(?=' + VERB_START + '\\b)|\\s+and\\s+(?=' + VERB_START + '\\b))', 'i'))
      .map((part) => part.trim()).filter((part) => part && !onlyWakeWords.test(part));
  }

  function understandJSON(clause, contextJSON) {
    try {
      return JSON.stringify(understand(clause, JSON.parse(contextJSON || '{}')));
    } catch (error) {
      return JSON.stringify({ actions: [{ op: 'none', say: 'Something went wrong understanding that (' + (error && error.message) + ').' }] });
    }
  }

  function clausesJSON(text) { return JSON.stringify(clauses(text)); }

  /**
   * Words to prime an on-device speech model with (Whisper reads this as text it just heard): your classes, the names
   * of what's on your lists, and the words commands use, so it writes "pset 3 for COS 324" and not "piece set 3 for cause".
   */
  function hints(ctx) {
    ctx = ctx || {};
    const classes = knownCourses(ctx).slice(0, 16);
    const names = [];
    const seen = new Set();
    const add = (value) => {
      const name = String(value || '').replace(/\s+/g, ' ').trim();
      if (!name || name.length > 40 || seen.has(name.toLowerCase())) return;
      seen.add(name.toLowerCase());
      names.push(name);
    };
    for (const a of ctx.assignments || []) if (!a.done) add(a.title);
    for (const line of ctx.lines || []) if (line.kind === 'todo' && !line.checked) add(line.text);
    let text = 'Pset 3 for ' + (classes[0] || 'COS 324') + ' due Thursday at 11:59 pm. Move it to Home, Upcoming or Done.';
    if (classes.length) text += ' Classes: ' + classes.join(', ') + '.';
    let list = '';
    for (const name of names) {
      if (text.length + list.length + name.length > 560) break;
      list += (list ? ', ' : ' ') + name;
    }
    return text + (list ? list + '.' : '');
  }

  /** Of the speech recognizer's guesses, the one that makes the most sense as commands for your lists. */
  function best(alternatives, ctx) {
    const options = (alternatives || []).map((t) => String(t || '').trim()).filter(Boolean);
    let bestText = options[0] || '';
    let bestScore = -Infinity;
    options.forEach((text, index) => {
      let score = -index * 0.25;   // the recognizer's first guess wins a tie
      try {
        for (const clause of clauses(text)) {
          for (const action of understand(clause, ctx).actions) score += action.op === 'none' ? -3 : action.op === 'pick' ? 0.5 : 1;
        }
      } catch (error) { score -= 10; }
      if (score > bestScore) { bestScore = score; bestText = text; }
    });
    return bestText;
  }

  function bestJSON(alternativesJSON, contextJSON) {
    try { return best(JSON.parse(alternativesJSON || '[]'), JSON.parse(contextJSON || '{}')); } catch (error) { return ''; }
  }

  root.DeadlinesVoice = { version: 2, clauses, clausesJSON, understand, understandJSON, best, bestJSON, describeDue, normalize, parseWhen, canon, fit, hints };
})(typeof globalThis !== 'undefined' ? globalThis : this);
