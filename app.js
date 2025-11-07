// Family tree app
const DATA_URL = 'family_data.json';
const I18N = {
  en: {
    title: "Family Tree",
    start_person: "Start person:",
    center: "Center",
    tip: "Tip: Click a node to open details. Use ↑ and ↓ chevrons to navigate parents/children.",
    back: "← Back to family tree",
    born: "Born:",
    died: "Died:",
    age: "age",
    spouse: "Spouse:",
    children: "Children:"
  },
  ru: {
    title: "Семейное древо",
    start_person: "Начальная персона:",
    center: "Центрировать",
    tip: "Подсказка: нажмите на узел для деталей. Используйте стрелки ↑ и ↓ для перехода к родителям/детям.",
    back: "← Назад к древу",
    born: "Рождение:",
    died: "Смерть:",
    age: "лет",
    spouse: "Супруг(а):",
    children: "Дети:"
  }
};

let LANG = localStorage.getItem('tree_lang') || 'en';
function applyI18n() {
  const dict = I18N[LANG] || I18N.en;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const k = el.getAttribute('data-i18n');
    if (dict[k]) el.textContent = dict[k];
  });
  // Update button labels that are not in DOM yet when built dynamically handled elsewhere
  const backBtn = document.getElementById('backToTree');
  if (backBtn) backBtn.textContent = dict.back;
}


// Utility: format dates
function fmtDate(d) {
  if (!d) return '';
  // Attempt YYYY-MM-DD → DD MMM YYYY
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
    const [y,m,da] = d.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m-1, da));
    return dt.toLocaleDateString(LANG === 'ru' ? 'ru-RU' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  return d; // fallback raw
}

// Compute age (alive) or age at death
function calcAge(birthDateStr, deathDateStr=null) {
  if (!birthDateStr) return null;
  const parse = (s)=>{
    if (!s) return null;
    const m = s.match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
    if (!m) return null;
    const y = +m[1], mo = +(m[2]||'1'), d = +(m[3]||'1');
    return new Date(Date.UTC(y, mo-1, d));
  };
  const b = parse(birthDateStr);
  if (!b) return null;
  const end = deathDateStr ? parse(deathDateStr) : new Date();
  if (!end) return null;
  let age = end.getUTCFullYear() - b.getUTCFullYear();
  const md = end.getUTCMonth() - b.getUTCMonth();
  if (md < 0 || (md===0 && end.getUTCDate() < b.getUTCDate())) age--;
  return age;
}

let PEOPLE = new Map();
let ROOT_ID = null; // current centered person
let PEOPLE_LIST = []; // for dropdown

function loadData() {
  return fetch(DATA_URL).then(r => r.json()).then(j => {
    PEOPLE.clear();
    PEOPLE_LIST = j.people || [];
    for (const p of PEOPLE_LIST) {
      PEOPLE.set(p.id, p);
    }
    // Choose a default root: first person with both parents or just first in list
    let candidate = PEOPLE_LIST.find(p => p.motherId || p.fatherId) || PEOPLE_LIST[0];
    ROOT_ID = '_fe88cfb133f7639f0878f383d82';
    return j;
  });
}

function personLabel(p) {
  if (!p) return 'Unknown';
  const parts = [p.givenName, p.surname].filter(Boolean);
  return parts.join(' ');
}

function buildStartPersonSelect() {
  const sel = document.getElementById('startPersonSelect');
  sel.innerHTML = '';
  PEOPLE_LIST.sort((a,b)=>personLabel(a).localeCompare(personLabel(b))).forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = personLabel(p);
    sel.appendChild(opt);
  });
  if (ROOT_ID) sel.value = ROOT_ID;
  document.getElementById('centerOnStart').onclick = () => {
    ROOT_ID = sel.value;
    renderTree();
  };
}

// Build 4-generation window: current, parents, grandparents, great-grandparents (up to 3 above)
function getAncestorsWindow(centerId) {
  const gens = []; // array of arrays, gen 0 (center) to gen -3
  const level0 = [centerId].filter(id => PEOPLE.has(id));
  const level1 = [];
  const level2 = [];
  const level3 = [];

  const addParents = (id, arr) => {
    const p = PEOPLE.get(id);
    if (!p) return;
    if (p.fatherId && PEOPLE.has(p.fatherId)) arr.push(p.fatherId);
    if (p.motherId && PEOPLE.has(p.motherId)) arr.push(p.motherId);
  };

  level0.forEach(id => addParents(id, level1));
  level1.forEach(id => addParents(id, level2));
  level2.forEach(id => addParents(id, level3));

  gens.push(level3); // top row
  gens.push(level2);
  gens.push(level1);
  gens.push(level0); // bottom row = center

  return gens;
}

// Build children row (one level below center) — used for chevron menu
function getChildren(centerId) {
  const p = PEOPLE.get(centerId);
  if (!p || !p.childrenIds) return [];
  return p.childrenIds.filter(id => PEOPLE.has(id));
}

// Build parents menu (one level above top-most visible who still has parents)
function getKnownParents(id) {
  const p = PEOPLE.get(id);
  const res = [];
  if (p?.fatherId && PEOPLE.has(p.fatherId)) res.push(p.fatherId);
  if (p?.motherId && PEOPLE.has(p.motherId)) res.push(p.motherId);
  return res;
}

function createNode(p) {
  const node = document.createElement('div');
  node.className = 'node';
  node.onclick = (e) => { e.stopPropagation(); openPerson(p.id); };
  const photo = document.createElement('img');
  photo.className = 'photo';
  photo.src = p.photo || 'images/placeholder.png';
  photo.alt = personLabel(p);
  const name = document.createElement('div');
  name.className = 'name';
  name.textContent = personLabel(p);
  const meta = document.createElement('div');
  meta.className = 'meta';

  const birthStr = p.birth?.date ? `b. ${fmtDate(p.birth.date)}` : '';
  const deathStr = p.death?.date ? `d. ${fmtDate(p.death.date)}` : '';
  const age = p.death?.date ? null : calcAge(p.birth?.date || null);
  const ageStr = age !== null ? ` • age ${age}` : '';
  meta.textContent = [birthStr, deathStr].filter(Boolean).join('  ') + ageStr;

  node.appendChild(photo);
  node.appendChild(name);
  node.appendChild(meta);
  return node;
}

function renderTree() {
  const container = document.getElementById('treeContainer');
  container.innerHTML = '';

  if (!ROOT_ID || !PEOPLE.has(ROOT_ID)) {
    container.textContent = 'No data available.';
    return;
  }

  const gens = getAncestorsWindow(ROOT_ID); // 4 rows

  const tree = document.createElement('div');
  tree.className = 'tree';

  // For each generation row, render nodes + chevrons/menus where applicable
  gens.forEach((ids, idx) => {
    const row = document.createElement('div');
    row.className = 'generation';
    ids = Array.from(new Set(ids)); // dedupe

    if (ids.length === 0) {
      const placeholder = document.createElement('div');
      placeholder.textContent = '—';
      placeholder.style.color = '#94a3b8';
      row.appendChild(placeholder);
    } else {
      ids.forEach(id => {
        const p = PEOPLE.get(id);
        const node = createNode(p);

        // Up-chevron: if this node has known parents (for top-most row) OR if user wants to navigate further up from any row
        const parents = getKnownParents(id);
        if (parents.length) {
          const up = document.createElement('div');
          up.className = 'chevron up';
          up.innerHTML = '↑';
          up.onclick = (e) => {
            e.stopPropagation();
            showMenu(up, parents.map(pid => ({
              id: pid, label: personLabel(PEOPLE.get(pid))
            })), (chosenId) => {
              ROOT_ID = chosenId;
              renderTree();
            });
          };
          node.appendChild(up);
        }

        // Down-chevron: show if person has children
        const kids = getChildren(id);
        if (kids.length) {
          const down = document.createElement('div');
          down.className = 'chevron down';
          down.innerHTML = '↓';
          down.onclick = (e) => {
            e.stopPropagation();
            showMenu(down, kids.map(cid => ({
              id: cid, label: personLabel(PEOPLE.get(cid))
            })), (chosenId) => {
              ROOT_ID = chosenId;
              renderTree();
            });
          };
          node.appendChild(down);
        }

        row.appendChild(node);
      });
    }

    tree.appendChild(row);
  });

  container.appendChild(tree);
  // Close menus when clicking elsewhere
  document.addEventListener('click', closeMenus, { once: true });
}

function closeMenus() {
  document.querySelectorAll('.menu').forEach(m => m.remove());
}

function showMenu(anchorEl, items, onChoose) {
  closeMenus();
  const menu = document.createElement('div');
  menu.className = 'menu';
  const ul = document.createElement('ul');
  items.forEach(it => {
    const li = document.createElement('li');
    li.textContent = it.label;
    li.onclick = (e) => {
      e.stopPropagation();
      onChoose(it.id);
      menu.remove();
    };
    ul.appendChild(li);
  });
  menu.appendChild(ul);
  anchorEl.parentElement.appendChild(menu);
}

// Person detail view
function openPerson(id) {
  const p = PEOPLE.get(id);
  if (!p) return;
  const treeView = document.getElementById('treeView');
  const personView = document.getElementById('personView');
  treeView.classList.add('hidden');
  personView.classList.remove('hidden');

  const card = document.getElementById('personCard');
  card.innerHTML = '';

  const img = document.createElement('img');
  img.src = p.photo || 'images/placeholder.png';
  img.alt = personLabel(p);

  const info = document.createElement('div');
  const h2 = document.createElement('h2');
  let nameLine = personLabel(p);
  if (p.gender === 'F' && p.maidenSurname) {
    nameLine += ` (${p.maidenSurname})`;
  }
  h2.textContent = nameLine;

  const rows = [];
  // DOB, age (alive only), place of birth
  const bDate = p.birth?.date ? fmtDate(p.birth.date) : '—';
  const bPlace = p.birth?.place || '—';
  const ageAlive = p.death?.date ? null : calcAge(p.birth?.date || null);
  rows.push(`<div class="row"><strong>${(I18N[LANG]||I18N.en).born}</strong> ${bDate} · ${bPlace}${ageAlive!==null ? " · " + (I18N[LANG]||I18N.en).age + " " + ageAlive : ""}</div>`);

  // DOD, age at death, place of death (for deceased)
  if (p.death?.date || p.death?.place) {
    const dDate = p.death?.date ? fmtDate(p.death.date) : '—';
    const dPlace = p.death?.place || '—';
    const ageAtDeath = (p.death?.date && p.birth?.date) ? calcAge(p.birth.date, p.death.date) : null;
    rows.push(`<div class="row"><strong>${(I18N[LANG]||I18N.en).died}</strong> ${dDate} · ${dPlace}${ageAtDeath!==null ? " · " + (I18N[LANG]||I18N.en).age + " " + ageAtDeath : ""}</div>`);
  }

  // Spouse(s)
  const spouses = (p.spouseIds || []).map(id => PEOPLE.get(id)).filter(Boolean);
  if (spouses.length) {
    rows.push(`<div class="row"><strong>${(I18N[LANG]||I18N.en).spouse}</strong> ${spouses.map(personLabel).join(", ")}</div>`);
  }

  // Children
  const kids = (p.childrenIds || []).map(id => PEOPLE.get(id)).filter(Boolean);
  if (kids.length) {
    rows.push(`<div class="row"><strong>${(I18N[LANG]||I18N.en).children}</strong> ${kids.map(personLabel).join(", ")}</div>`);
  }

  info.appendChild(h2);
  rows.forEach(html => {
    const div = document.createElement('div');
    div.className = 'row';
    div.innerHTML = html;
    info.appendChild(div);
  });

  card.appendChild(img);
  card.appendChild(info);

  document.getElementById('backToTree').textContent = (I18N[LANG]||I18N.en).back;
  document.getElementById('backToTree').onclick = () => {
    document.getElementById('personView').classList.add('hidden');
    document.getElementById('treeView').classList.remove('hidden');
    renderTree(); // keep centered on same person
  };
}

loadData().then(() => {
  const langSel = document.getElementById('langToggle');
  if (langSel) { langSel.value = LANG; langSel.onchange = () => { LANG = langSel.value; localStorage.setItem('tree_lang', LANG); applyI18n(); renderTree(); }; }
  applyI18n();
  buildStartPersonSelect();
  renderTree();
});
