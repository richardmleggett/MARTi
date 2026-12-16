(() => {
  const form = document.getElementById('projectAccessForm');
  const search = document.getElementById('projectAccessSearch');
  const all = document.getElementById('projectAccessAll');
  const assigned = document.getElementById('projectAccessAssigned');
  const selectShown = document.getElementById('projectAccessSelectShown');
  const empty = document.getElementById('projectAccessEmpty');
  const summary = document.getElementById('projectAccessSummary');
  const save = document.getElementById('projectAccessSave');
  const projects = Array.from(form.querySelectorAll('[data-access-project]'), row => ({
    row,
    name: row.querySelector('label').textContent.trim().toLowerCase(),
    checkbox: row.querySelector('input')
  }));
  let assignedOnly = false;
  let shown = projects;

  function updateSelection() {
    const selected = projects.filter(project => project.checkbox.checked).length;
    const added = projects.filter(project => project.checkbox.checked && !project.checkbox.defaultChecked).length;
    const removed = projects.filter(project => !project.checkbox.checked && project.checkbox.defaultChecked).length;
    const count = selected === 1 ? '1 project' : `${selected} projects`;
    const changed = added > 0 || removed > 0;

    summary.textContent = changed
      ? `${count} selected · ${added} added, ${removed} removed${removed ? ' · Saving will sign the user out' : ''}`
      : `${count} assigned`;
    save.disabled = !changed;
    selectShown.disabled = !shown.length;
    selectShown.textContent = shown.length && shown.every(project => project.checkbox.checked)
      ? 'Clear all shown' : 'Select all shown';
  }

  function filterProjects() {
    const query = search.value.trim().toLowerCase();
    shown = projects.filter(project => {
      const visible = project.name.includes(query) && (!assignedOnly || project.checkbox.defaultChecked);
      project.row.classList.toggle('d-none', !visible);
      return visible;
    });
    empty.hidden = shown.length > 0;
    updateSelection();
  }

  function showAssigned(only) {
    assignedOnly = only;
    assigned.setAttribute('aria-pressed', String(only));
    all.setAttribute('aria-pressed', String(!only));
    assigned.classList.toggle('active', only);
    all.classList.toggle('active', !only);
    filterProjects();
  }

  search.addEventListener('input', filterProjects);
  search.addEventListener('keydown', event => {
    if (event.key === 'Enter') event.preventDefault();
  });
  all.addEventListener('click', () => showAssigned(false));
  assigned.addEventListener('click', () => showAssigned(true));
  selectShown.addEventListener('click', () => {
    const check = shown.some(project => !project.checkbox.checked);
    for (const project of shown) project.checkbox.checked = check;
    updateSelection();
  });
  form.addEventListener('change', event => {
    if (event.target.name === 'project') updateSelection();
  });

  document.getElementById('projectAccessFilters').hidden = false;
  filterProjects();
})();
