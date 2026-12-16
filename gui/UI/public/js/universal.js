var taxonomicLevelDict = {"no rank":0, "Domain":1, "Kingdom":2, "Phylum":3, "Class":4, "Order":5, "Family":6, "Genus":7, "Species":8, "Subspecies":9, "All Levels":10};
var taxonomicLevelDictRev = {"0":"no rank", "1":"domain", "2":"kingdom", "3":"phylum", "4":"class", "5":"order", "6":"family", "7":"genus", "8":"species", "9":"subspecies", "10":"all Levels"};

var taxonomicRankSelectedText;
var taxonomicRankSelectedTextLowerCase;
var selectedTaxonomicGroup = '';

function initialiseTaxonomyOptions(barId) {
  const bar = document.getElementById(barId);
  const toggle = bar.querySelector('.martiTaxonomyToggle');
  const summary = bar.querySelector('.martiTaxonomySummary');
  const controls = document.getElementById(toggle.getAttribute('aria-controls'));
  const rank = controls.querySelector('[data-taxonomy-rank]');
  const group = controls.querySelector('[data-taxonomy-group]');
  const groupRow = group.closest('.martiTaxonomyOption');
  const abundance = controls.querySelector('[data-taxonomy-abundance]');

  bar.classList.toggle('topToggled', document.body.classList.contains('sidebar-toggled'));

  function updateSummary() {
    const cutoff = controls.querySelector('.abundance-button > .active');
    const parts = [
      groupRow.hidden ? '' : group.textContent.trim(),
      rank.textContent.trim(),
      cutoff ? cutoff.textContent.trim() : '',
      abundance.textContent.trim() === 'bp yield' ? 'bp yield' : ''
    ];
    const text = parts.filter(Boolean).join(' · ');
    if (summary.textContent !== text) summary.textContent = text;
  }

  toggle.addEventListener('click', () => {
    toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') === 'false'));
  });

  bar.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !toggle.getClientRects().length ||
        toggle.getAttribute('aria-expanded') === 'false' || event.target.closest('.dropdown.show')) return;
    event.preventDefault();
    toggle.setAttribute('aria-expanded', 'false');
    toggle.focus();
  });

  // The existing controls also update when available cutoffs arrive from the server.
  const observer = new MutationObserver(updateSummary);
  observer.observe(controls, {
    subtree: true,
    childList: true,
    characterData: true,
    attributeFilter: ['class', 'hidden']
  });
  updateSummary();
}

function initialiseTaxonomicGroupSelector(id, onChange) {
  var toggle = $(id);
  var menu = toggle.siblings('.dropdown-menu');
  for (const group of ['', ...Object.keys(TaxonomicGroups.groups)]) {
    $('<button>', { type: 'button', class: 'dropdown-item', 'data-taxonomic-group': group,
      text: group || 'All taxa' }).appendTo(menu);
  }

  function showSelection() {
    var label = selectedTaxonomicGroup || 'All taxa';
    toggle.text(label).attr('aria-label', 'Taxonomic group: ' + label);
    menu.find('[data-taxonomic-group]').each(function() {
      var active = this.dataset.taxonomicGroup === selectedTaxonomicGroup;
      $(this).toggleClass('active', active).attr('aria-current', active ? 'true' : null);
    });
  }

  showSelection();
  menu.on('click', '[data-taxonomic-group]', function() {
    if (this.dataset.taxonomicGroup === selectedTaxonomicGroup) return;
    selectedTaxonomicGroup = this.dataset.taxonomicGroup;
    showSelection();
    onChange();
  });
}

var colourPalettes = {
  default11: ['#a6cee3', '#1f78b4', '#b2df8a', '#33a02c', '#fb9a99', '#e31a1c', '#fdbf6f', '#ff7f00', '#cab2d6', '#6a3d9a', '#ffed75'],
  colorgorical14:["#4f8c9d", "#a7dcf9", "#154e56", "#6ce9d3", "#069668", "#86ec5a", "#709f0f", "#c5df72", "#754819", "#d79d91", "#c64e68",
  "#f7931e", "#fd5925", "#fd1e6e", "#374e07"],
  tolColorBlindLight9: ['#77AADD','#99DDFF','#44BB99','#BBCC33','#AAAA00','#EEDD88','#EE8866','#FFAABB','#DDDDDD'],
  tolRainbow21: ["#771155", "#AA4488", "#CC99BB", "#114477", "#4477AA", "#77AADD", "#117777", "#44AAAA", "#77CCCC", "#117744", "#44AA77", "#88CCAA", "#777711", "#AAAA44", "#DDDD77", "#774411", "#AA7744", "#DDAA77", "#771122", "#AA4455", "#DD7788"],
  // sRGB values from Polychrome's kelly.colors, in Kelly's published order.
  kelly22: ['#F2F3F4', '#222222', '#F3C300', '#875692', '#F38400', '#A1CAF1', '#BE0032', '#C2B280',
    '#848482', '#008856', '#E68FAC', '#0067A5', '#F99379', '#604E97', '#F6A600', '#B3446C',
    '#DCD300', '#882D17', '#8DB600', '#654522', '#E25822', '#2B3D26'],
  large24: ['#556b2f', '#a0522d', '#483d8b', '#5f9ea0', '#008000', '#9acd32', '#00008b', '#8b008b', '#ff4500', '#ffa500', '#ffff00',
    '#deb887', '#00ff00', '#00fa9a', '#dc143c', '#00ffff', '#00bfff', '#0000ff', '#d8bfd8', '#ff00ff', '#1e90ff', '#db7093','#ff1493', '#ee82ee']
};
colourPalettes.kelly20 = colourPalettes.kelly22.slice(2);

var selectedPalette = "default11";
var comparePlotColorPalette = d3.scale.ordinal()
    .range(colourPalettes[selectedPalette]);
var dashboardPlotColorPalette = d3.scale.ordinal()
    .range(colourPalettes[selectedPalette]);

// var ctColor = d3.scale.ordinal()
//     .range(colourPalettes[selectedPalette]);

var dashboardColorIndex = colourPalettes[selectedPalette].length;

function thousandsSeparators(num) {
  var num_parts = num.toString().split(".");
  num_parts[0] = num_parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return num_parts.join(".");
};

// Size inline SVG legends to their rendered labels, including when a plot tab is hidden.
function compactLegendWidth(svg) {
  var group = svg.firstChild;
  var box = group.getBBox();
  if (box.width) return Math.ceil(box.x + box.width) + 6;

  var context = document.createElement('canvas').getContext('2d');
  var swatch = group.querySelector('rect');
  var width = swatch ? Number(swatch.getAttribute('width')) : 0;
  Array.prototype.forEach.call(group.querySelectorAll('text'), function (label) {
    var style = window.getComputedStyle(label);
    context.font = style.fontSize + ' ' + style.fontFamily;
    width = Math.max(width, Number(label.getAttribute('x')) + context.measureText(label.textContent).width);
  });
  return Math.ceil(width) + 6;
}

// Keep sample axis labels readable as the available space per sample changes.
function formatCompareSampleAxis(axis, data, scale, heatmap) {
  var positions = scale.range();
  var pitch = positions.length > 1 ? Math.abs(positions[1] - positions[0]) : scale.rangeBand();
  var fontSize = pitch >= 140 ? 14 : pitch >= 80 ? 13 : pitch >= 40 ? 12 :
    pitch >= 18 ? 11 : pitch >= 12 ? 10 : pitch >= 9 ? 9 : 8;
  var context = document.createElement('canvas').getContext('2d');
  context.font = fontSize + 'px Arial, sans-serif';
  var names = data.map(function (sample) {
    return String(compareSampleDisplayNameById(sample.runId, sample.sample));
  });
  var angle = pitch >= Math.max.apply(null, names.map(function (name) {
    return context.measureText(name).width + 12;
  })) ? 0 : pitch >= 32 ? 45 : 90;

  axis.selectAll('.tick').each(function (index) {
    var tick = d3.select(this);
    tick.style('display', null);
    var label = tick.select('text');
    label.text(names[index])
      .style('font-family', 'Arial, Helvetica, sans-serif')
      .style('font-size', fontSize + 'px')
      .style('text-anchor', angle === 0 ? 'middle' : 'start')
      .attr('x', 0)
      .attr('y', 9)
      .attr('dx', angle === 0 ? '0em' : '0.5em')
      .attr('dy', angle === 0 ? '1em' : angle === 45 ? '.71em' : '-0.25em')
      .attr('transform', angle ?
        'translate(' + (angle === 45 ? 8 : Math.round(fontSize * 0.3) +
          (heatmap ? Math.max(0, 10 - fontSize) : 0)) + ',4) rotate(' + angle + ')' : null);
    label.append('title').text(names[index]);
  });
}

function sampleBarcodeNumber(barcode) {
  var code = /^(?:bc|barcode)?(\d+)$/i.exec(String(barcode ?? '').trim());
  return code ? Number(code[1]) : null;
}

function formatBarcodeLabel(barcode) {
  var label = String(barcode ?? '').trim();
  if (!label) return '—';
  var number = sampleBarcodeNumber(label);
  if (number === 0) return 'None';
  if (Number.isInteger(number) && number > 0) return 'BC' + String(number).padStart(2, '0');
  return label;
}

function getValueCaseInsensitive(obj, inputKey) {
    const normalizedInputKey = inputKey.toLowerCase(); // Normalize the input key
    const matchingKey = Object.keys(obj).find(key => key.toLowerCase() === normalizedInputKey);

    if (matchingKey !== undefined) {
        return obj[matchingKey]; // Return the value associated with the matching key
    } else {
        return undefined; // Key not found
    }
}

function totalYieldFormatter(num) {
    if (num >= 1000000000) {
      return (num / 1000000000).toFixed(2) + " Gbp";
    } else if (num >= 1000000) {
      return (num / 1000000).toFixed(2) + " Mbp";
    } else if (num >= 1000) {
      return (num / 1000).toFixed(2) + " Kbp";
    } else {
      return num + " bp";
    }
};

function capitaliseFirstLetter(string) {
    return string.charAt(0).toUpperCase() + string.slice(1);
}


function lcaFormat(lca){
  var value = Number(lca);
  if (!Number.isFinite(value)) {
    return lca;
  }
  return Number.isInteger(value) ? value.toFixed(1) : String(value);
}

function updateMinimumAbundanceButtons(selector, availableLcas, selectedLabel) {
  var cutoffs = availableLcas.map(function(lca) {
    return lca.replace(/^lca_/, "");
  }).sort(function(a, b) {
    return Number(a) - Number(b);
  });

  var selectedCutoff = lcaFormat((selectedLabel || "").replace(/%$/, ""));
  if (cutoffs.indexOf(selectedCutoff) === -1) {
    selectedCutoff = cutoffs.indexOf("0.1") !== -1 ? "0.1" : cutoffs[0];
  }

  var container = $(selector).empty();
  cutoffs.forEach(function(cutoff) {
    var label = (cutoff === "0.0" ? "0" : cutoff.replace(/\.0$/, "")) + "%";
    $("<button>", {
      type: "button",
      class: "btn btn-primary" + (cutoff === selectedCutoff ? " active" : ""),
      text: label
    }).appendTo(container);
  });

  return selectedCutoff;
}


function openFullscreen(fullScreen) {
  $(".toolTip").appendTo(fullScreen)
  if (fullScreen.requestFullscreen) {
    fullScreen.requestFullscreen();
  } else if (fullScreen.mozRequestFullScreen) { /* Firefox */
    fullScreen.mozRequestFullScreen();
  } else if (fullScreen.webkitRequestFullscreen) { /* Chrome, Safari & Opera */
    fullScreen.webkitRequestFullscreen();
  } else if (fullScreen.msRequestFullscreen) { /* IE/Edge */
    fullScreen.msRequestFullscreen();
  }
};

function closeFullscreen() {
  $(".toolTip").appendTo(document.body)
  if (document.exitFullscreen) {
    document.exitFullscreen();
  } else if (document.mozCancelFullScreen) {
    document.mozCancelFullScreen();
  } else if (document.webkitExitFullscreen) {
    document.webkitExitFullscreen();
  } else if (document.msExitFullscreen) {
    document.msExitFullscreen();
  }
};

function exitHandler() {
    if (!document.fullscreenElement && !document.webkitIsFullScreen && !document.mozFullScreen && !document.msFullscreenElement) {
      $("[id^=fullScreenCloseIcon]").hide();
      $("[id^=fullScreenOpenIcon]").show();
      $(".card-body-custom").removeClass("fullScreen");
      $(".toolTip").appendTo(document.body);
      if($("#donutPlot").length){
            toggleDonutLegendOff();
        }
    }
};


function isFullScreen () {
  if (document.fullscreenElement ||
    document.mozFullScreenElement ||
    document.webkitFullscreenElement ||
    document.msFullscreenElement ) {
    return true;
  }
  return false;
}

function fullScreenIconStart() {

  document.addEventListener('fullscreenchange', exitHandler);
  document.addEventListener('webkitfullscreenchange', exitHandler);
  document.addEventListener('mozfullscreenchange', exitHandler);
  document.addEventListener('MSFullscreenChange', exitHandler);

  $("[id^=fullScreenOpenIcon]").click(function() {
    $(this).hide();
    $("[id^=fullScreenCloseIcon]").show();
    $(".card-body-custom").addClass("fullScreen");
  });

  $("[id^=fullScreenCloseIcon]").click(function() {
    $(this).hide();
    $("[id^=fullScreenOpenIcon]").show();
    $(".card-body-custom").removeClass("fullScreen");
  });

  $("[id^=fullScreenCloseIcon]").hide();


};



function getDate(){
var d = new Date()
var monthArray = ["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"];
var month = monthArray[d.getMonth()];
var date = d.getFullYear() + "-" + month + "-" + d.getDate()
return date;
};

function getTime(){
var d = new Date()
var time = d.getHours() + "-" + d.getMinutes() + "-" + d.getSeconds()
return time;
};

function urlFormat(){
  if (restrictedProjectBrowsing && window.location.pathname.startsWith('/project/')) return;
  var route = !restrictedProjectBrowsing && currentPage !== 'Projects' && clientProject
    ? '/project/' + encodeURIComponent(clientProject) : '/';
  if (window.location.pathname !== route) window.history.pushState(null, document.title, route);
}

$(document).ready(function() {

toolTipDiv = d3.select("body").append("div")
    .attr("class", "toolTip")
    .style("opacity", 0)
    .style("top", "0px")
    .style("left", "0px")
    .style("color", "black");




  toggleAlertsDropdown(); // Run on page load

  // Detect sidebar navigation clicks (if using dynamic navigation)
  $(".nav-item").on("click", function () {
      setTimeout(toggleAlertsDropdown, 100); // Small delay for page update
  });

});

function toggleAlertsDropdown() {

  let currentPage = $("#pageTitle").text().trim();

    console.log("Current Page: " + currentPage);
  if (currentPage === "Dashboard") {
      $("#alertsDropdown").show(); // Show alert icon
  } else {
      $("#alertsDropdown").hide(); // Hide alert icon
  }


    $("#alertsDropdown").on("click", function () {
      $("#alertBellCounter").fadeOut();
  });

}

function tooltipPos(x){
  var width = toolTipDiv[0][0].clientWidth;
  var position = x;
  if (width + x > window.innerWidth){
    position = x - width;
  }

  return position;
};

function tooltipPosY(y){
  var height   = toolTipDiv[0][0].clientHeight;
  var top      = y - 0; // your current offset
  var winTop   = window.pageYOffset || document.documentElement.scrollTop || 0;
  var winH     = window.innerHeight || document.documentElement.clientHeight || 0;

  // if it would overflow the bottom, flip it above the cursor
  if (top + height > winTop + winH) {
    top = y - height - 12;
  }
  // clamp to top of viewport
  if (top < winTop) {
    top = winTop + 4;
  }
  return top;
}

function tooltipPositionAroundCursor(event, width, height) {
  var gap = 12, edge = 8;
  var viewportWidth = window.innerWidth || document.documentElement.clientWidth;
  var viewportHeight = window.innerHeight || document.documentElement.clientHeight;
  var x = event.clientX, y = event.clientY;
  var left = x + gap + width + edge <= viewportWidth ? x + gap : x - width - gap;
  var top = y + gap + height + edge <= viewportHeight ? y + gap : y - height - gap;
  return {
    left: Math.max(edge, Math.min(left, viewportWidth - width - edge)),
    top: Math.max(edge, Math.min(top, viewportHeight - height - edge))
  };
}


function isEmpty(obj) {
    for(var key in obj) {
        if(obj.hasOwnProperty(key))
            return false;
    }
    return true;
}

function findWithAttr(array, attr, value) {
    for(var i = 0; i < array.length; i += 1) {
        if(array[i][attr] == value) {
            return i;
        }
    }
    return -1;
}

function assignToObject(obj, keyPath, value) {
   lastKeyIndex = keyPath.length-1;
   for (var i = 0; i < lastKeyIndex; ++ i) {
     key = keyPath[i];
     if (!(key in obj)){
       obj[key] = {}
     }
     obj = obj[key];
   }
   obj[keyPath[lastKeyIndex]] = value;
}

function checkNested(obj) {
  var args = Array.prototype.slice.call(arguments, 1);

  for (var i = 0; i < args.length; i++) {
    if (!obj || !obj.hasOwnProperty(args[i])) {
      return false;
    }
    obj = obj[args[i]];
  }
  return true;
}

function hexToRgb(hex) {
  var result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return result ? {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16)
  } : null;
};

function rank(r) {
  var firstData = r[0];
  if (r.length > 1 ){
    return "n/a"
  } else {
    return firstData.ncbiRank
  }
};

function ncbiID(r) {
  var firstData = r[0];
  // if (r.length > 1 ){
  if (firstData.threshold == "Other" ){
    return "n/a"
  } else {
    return firstData.ncbiID
  }
};

function rollupValue(r,field) {
  var firstData = r[0];
  if (r.length > 1 ){
    return "n/a"
  } else {
    return firstData[field]
  }
};

function thresholdName(r) {
  var firstData = r[0];
  if (firstData.threshold == "Other" ){
    return firstData.threshold;
  } else {
    return firstData.name;
  }
};

socket = io.connect();

var restrictedMode = false;
var restrictedProjectBrowsing = false;
var martiAccount = null;
var martiSigningOut = false;
uuid = null;
currentPage = "";
currentDashboardSampleName = "";
currentDashboardSampleRun = "";
compareSampleObjectArray = [];
var clientProject = "";
var clientSample = null;

socket.on('connect', () => {
  console.log("Connected to server");

  var windowPath = window.location.pathname.split("/");

  const projectRoute = windowPath[1] === 'project' ? decodeURIComponent(windowPath[2] || '') : '';

  if (windowPath[1] == "sample"){
    clientSample = windowPath[2];
  }

  socket.emit("register-request", {
    uuid: uuid,
    currentDashboardSampleName: currentDashboardSampleName,
    currentDashboardSampleRun: currentDashboardSampleRun,
    compareSampleObjectArray: compareSampleObjectArray,
    projectRoute,
    clientSample: clientSample
  });
});


socket.on('register-response', response => {
  const reconnected = martiAccount && uuid && uuid !== response.id;
  uuid = response.id;
  restrictedMode = response.mode;
  martiAccount = response.account;
  restrictedProjectBrowsing = restrictedMode && !martiAccount;
  if (reconnected) {
    window.location.reload();
    return;
  }
  console.log("id: " + response.id);
  console.log("mode: " + restrictedMode);

  socket.emit('client-version-request',{
    clientId: uuid
  });

  $(function() {
    $('#projects-item').prop('hidden', restrictedProjectBrowsing);
    $('#martiAccountControls').prop('hidden', !martiAccount);
    $('#martiAccountName').text(martiAccount?.username || '');
    $('#martiManageAccounts').prop('hidden', !martiAccount?.admin);
    $('#new-item').prop('hidden', Boolean(martiAccount && restrictedMode));
    initialiseMartiBrowsing();
  });

});

socket.on('disconnect', reason => {
  if (martiAccount && !martiSigningOut && reason === 'io server disconnect') window.location.reload();
});

$(function() {
  $('#martiSignOut').on('submit', function() { martiSigningOut = true; });
});



socket.on('hb_ping', function(data){
    socket.emit('hb_pong', {beat: 1});
    });

var latestGuiStatus = null;

function renderGuiStatus() {
  if (!latestGuiStatus) return;
  $("#currentClientCount").text(latestGuiStatus.clientCount);
  $("#currentGuiVersion").text("MARTi GUI v" + latestGuiStatus.martiGuiVersion);
}

$(renderGuiStatus);

socket.on('current-client-count', function(data){
  console.log("current number of user: " + data.clientCount);
  latestGuiStatus = data;
  renderGuiStatus();
});

const martiTableCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function sortMartiTableRows(table) {
  const header = table.tHead.querySelector('[aria-sort]');
  const body = table.tBodies[0];
  if (!header || body.rows.length < 2) return;
  const direction = header.getAttribute('aria-sort') === 'ascending' ? 1 : -1;
  const column = header.cellIndex;
  const rows = Array.from(body.rows);
  rows.sort(function(a, b) {
    const first = a.cells[column];
    const second = b.cells[column];
    if (first.hasAttribute('data-sort-number') && second.hasAttribute('data-sort-number')) {
      const x = first.dataset.sortNumber;
      const y = second.dataset.sortNumber;
      if (x === '' || y === '') return Number(x === '') - Number(y === '');
      const primary = Number(x) - Number(y);
      const secondary = Number(first.dataset.sortSecondary || 0) - Number(second.dataset.sortSecondary || 0);
      return (primary || secondary) * direction;
    }
    return martiTableCollator.compare(first.dataset.sortText ?? first.textContent.trim(),
      second.dataset.sortText ?? second.textContent.trim()) * direction;
  });
  body.append(...rows);
}

$(document).on('click', 'button[data-table-sort]', function() {
  const header = this.closest('th');
  const table = header.closest('table');
  const descending = header.getAttribute('aria-sort') === 'ascending';
  table.tHead.querySelector('[aria-sort]')?.removeAttribute('aria-sort');
  header.setAttribute('aria-sort', descending ? 'descending' : 'ascending');
  sortMartiTableRows(table);
});

socket.on('sample-removed', function(data) {
  socket.emit('current-compare-samples-request', { clientId: uuid });
  if (currentPage === 'Projects') refreshMartiProjects();
  if (currentPage === 'Samples') socket.emit('meta-request', { clientId: uuid });
  if (currentPage === 'Dashboard' && currentDashboardSampleName === data.sampleId &&
      currentDashboardSampleRun === data.runId) {
    currentDashboardSampleName = '';
    openMartiSamples();
  }
  if (currentPage === 'Compare') {
    var removed = compareSampleObjectArray.some(function(sample) {
      return sample.name === data.sampleId && sample.runId === data.runId;
    });
    if (removed) openMartiSamples();
  }
});
