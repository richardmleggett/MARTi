(() => {
  const search = document.getElementById('accountSearch');
  const status = document.getElementById('accountSearchStatus');
  const rows = Array.from(document.getElementById('accountRows').rows, row => ({
    row,
    username: row.cells[0].textContent.toLowerCase()
  }));

  function filterUsers() {
    const query = search.value.trim().toLowerCase();
    let matches = 0;
    for (const { row, username } of rows) {
      const visible = username.includes(query);
      row.classList.toggle('d-none', !visible);
      if (visible) matches++;
    }
    status.textContent = matches ? '' : 'No matching usernames.';
  }

  search.addEventListener('input', filterUsers);
  document.getElementById('accountSearchControl').hidden = false;
  filterUsers();
})();
