function updateSeasonalMartiLogo() {
  const now = new Date();
  document.documentElement.classList.toggle('marti-santa-hat', now.getMonth() === 11 && now.getDate() >= 10);

  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  setTimeout(updateSeasonalMartiLogo, nextMidnight - now);
}

updateSeasonalMartiLogo();
