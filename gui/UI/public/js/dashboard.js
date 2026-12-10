function initialiseDashboardPage() {
initialiseDashboardDiversity();
initialiseDashboardViews();
initialiseTaxonomicGroupSelector('#dashboardTaxonomicGroup', function() {
  if (!treeDataBoth) return;
  hideGenomeSpreadPanel();
  redrawDashboardTaxonomy();
});
initialiseTaxonomyOptions('dashboardTaxonomyOptionsBar');

socket.emit('abundance-options-request', { clientId: uuid, page: 'dashboard' });

    taxonomyDataTable = $('#selectedColumn').DataTable({
      "language": {
        "emptyTable": "No assignments at selected level."
      },
      "columns": [
        { "title": "Name","className": "wideColumn"},
        { "title": "Tax ID" },
        { "title": "Rank" },
        { "title": "Read Count" },
        { "title": "Summed Count" },
        { "title": "% of Analysed"},
        { "title": "Genome spread",
          "render": function(data, type) {
            if (type === 'sort' || type === 'type') {
              return genomeSpread.spreadSortValue(data);
            }
            if (type === 'filter' || type === 'export') {
              return data && typeof data.spreadRatio === 'number' ? data.spreadRatio.toFixed(2) : '';
            }
            return genomeSpread.spreadCellHtml(data);
          }
        },
        readStatsColumn('meanLength'),
        readStatsColumn('meanQ'),
        readStatsColumn('meanIdentity'),
        readStatsColumn('meanQueryCoverage')
      ],
      "columnDefs": [
        // { "targets": [0,1,2,3,4], "className": "dt-center"},
        { "targets": [2], "className": 'text-nowrap' },
        { "targets": [1,3,4,5], "className": "dt-right"},
        { "targets": [0,2], "className": "dt-left"},
        { "targets": [GENOME_SPREAD_COLUMN], "className": "dt-center", "type": "num", "visible": false},
        { "targets": READ_STATS_COLUMNS, "className": "dt-right", "type": "num", "visible": false}
          // {
          //     "targets": [ 6 ],
          //     "visible": false,
          //     "searchable": false
          // }
      ],
      "dom": 'Bt',
      "paging" : false,
      "order": [[ 5, "desc" ]],
      "buttons": [{
                  extend: 'copy',
                  title: function(){
                                  var d = getDate();
                                  var t = getTime();
                                  return dashboardSampleName + '_Taxonomic_Table_' + d + "_" + t;
                              },
                  className: 'd-none',
                  exportOptions: { columns: ':visible', orthogonal: 'export' },
                  attr:  {
                      id: 'taxaCopyButton'
                      }
                  },
                  {
                  extend: 'csv',
                  filename: function(){
                                  var d = getDate();
                                  var t = getTime();
                                  return dashboardSampleName + '_Taxonomic_Table_' + d + "_" + t;
                              },
                  className: 'd-none',
                  exportOptions: { columns: ':visible', orthogonal: 'export' },
                  attr:  {
                      id: 'taxaCsvButton'
                      }
                }]
    });

    // Clicking a taxon shows where its reads landed on its genome (genome spread)
    $('#selectedColumn tbody').on('click', 'tr', function(e) {
      if ($(e.target).closest('a').length) {
        return;
      }
      var taxid = this.getAttribute('data-taxid');
      if (!taxid || taxid === '0') {
        return;
      }
      $('#selectedColumn tbody tr').removeClass('genomeSpreadSelected');
      $(this).addClass('genomeSpreadSelected');
      requestGenomeSpread(Number(taxid), this.getAttribute('data-name'));
    });

    $('#genomeSpreadPanel').on('click', '.genomeSpreadClose', function() {
      hideGenomeSpreadPanel();
    });

    initialiseReadStatsColumns();

    $("#dataTableSearchBox").keyup(function() {
    taxonomyDataTable.search(this.value).draw();
    // updateTaxTable();
    });


        dashboardAmrTable = $('#dashboardAmrTable').DataTable({
          "language": {
            "emptyTable": "No AMR hits identified."
          },
        "columns": [
          { "title": "Name","className": "wideColumn"},
          { "title": "Antibiotic Resistance Ontology"},
          { "title": "Count"},
          { "title": "Putative host taxa" },
          { "title": "Putative plasmid hits" },
          { "title": "Average Accuracy"},
          { "title": "Description","className": "widerColumn"},
          { "title": "Resistance Mechanism"},
          { "title": "Gene Family"},
          { "title": "Drug Class","className": "widerColumn"}
        ],
          columnDefs: [
            { targets: "_all", "className": "dt-center"}
          ],
          "dom": 'Bt',
          "paging" : false,
          "order": [ 2, 'desc' ],
          "buttons": [{
                      extend: 'copy',
                      title: function(){
                                      var d = getDate();
                                      var t = getTime();
                                      return dashboardSampleName + '_chunk_' + dashboardAmrTableChunkSelected + '_AMR_' + d + "_" + t;
                                  },
                      className: 'd-none',
                      attr:  {
                          id: 'amrCopyButton'
                          }
                      },
                      {
                      extend: 'csv',
                      filename: function(){
                                      var d = getDate();
                                      var t = getTime();
                                      return dashboardSampleName + '_chunk_' + dashboardAmrTableChunkSelected + '_AMR_' + d + "_" + t;
                                  },
                      className: 'd-none',
                      attr:  {
                          id: 'amrCsvButton'
                          }}]
        });

        $("#dashboardAmrDataTableSearchBox").keyup(function() {
        dashboardAmrTable.search(this.value).draw();
        });

        $("#amrCsvExport").on("click", function() {
           $("#amrCsvButton").trigger("click");
        });

        $("#amrCopyExport").on("click", function() {
           $("#amrCopyButton").trigger("click");
        });

        $("#taxaCsvExport").on("click", function() {
           $("#taxaCsvButton").trigger("click");
        });

        $("#taxaCopyExport").on("click", function() {
           $("#taxaCopyButton").trigger("click");
        });

amrTableInitiated = false;
amrListCurrent = [];

resizeOptionsFullscreen();
initialiseDashboardDonut();
initialiseDashboardTree();
initialiseDashboardTreeMap();
initialiseDashboardSankey()

initialiseReadsDonut();
initialiseAmrDonut();
initialiseAmrHitsDonut()

dashboardAccumulationDataAvailable = false;

socket.emit('dashboard-meta-request',{
  clientId: uuid
});
socket.emit('dashboard-tree-request',{
  clientId: uuid,
  lca: "lca_"+lcaAbundanceDashboard
});


socket.emit('dashboard-accumulationChart-request',{
  clientId: uuid,
  rank:taxonomicRankSelectedTextLowerCase,
  lca: "lca_"+lcaAbundanceDashboard
});

socket.emit('dashboard-dashboardAmrTable-request',{
  clientId: uuid
});

socket.emit('dashboard-alerts-request', {
  clientId: uuid
});

initialiseDashboardNarrative();

d3.selectAll("input[name='includeAncestorNodes']").on("change", function() {
  globUpdate(globDonutData);
  });


  d3.select('#exportAmrDonutSVG').on('click', function(){
    dashboardAmrDonutExport("dashboardAmrDonutPlot","amrDonutLegend");
    var date = getDate() + "_" + getTime();
    var outputFilename = currentDashboardSampleName + "_amr_donut_lca_" + lcaAbundanceDashboard + "_" + date;
    save_as_svg_with_style('mergedAmrDonut','/css/dashboardAmrDonut.css',outputFilename,false,'merged-div');
  });

  d3.select('#exportAmrDonutPNG').on('click', function(){
    dashboardAmrDonutExport("dashboardAmrDonutPlot","amrDonutLegend");
    var date = getDate() + "_" + getTime();
    var outputFilename = currentDashboardSampleName + "_amr_donut_lca_" + lcaAbundanceDashboard + "_" + date;
    save_as_raster_with_style('mergedAmrDonut','/css/dashboardAmrDonut.css',outputFilename,2,'png',false,'merged-div');
  });

  d3.select('#exportAmrDonutJPG').on('click', function(){
    dashboardAmrDonutExport("dashboardAmrDonutPlot","amrDonutLegend");
    var date = getDate() + "_" + getTime();
    var outputFilename = currentDashboardSampleName + "_amr_donut_lca_" + lcaAbundanceDashboard + "_" + date;
    save_as_raster_with_style('mergedAmrDonut','/css/dashboardAmrDonut.css',outputFilename,2,'jpg',false,'merged-div');
  });


  d3.select('#exportDashboardAmrHitsDonutSVG').on('click', function(){
    dashboardAmrDonutExport("dashboardAmrHitsDonutPlot","amrHitsDonutLegend");
    var date = getDate() + "_" + getTime();
    var outputFilename = currentDashboardSampleName + "_amr_donut_lca_" + lcaAbundanceDashboard + "_" + date;
    save_as_svg_with_style('mergedAmrDonut','/css/dashboardAmrDonut.css',outputFilename,false,'merged-div');
  });

  d3.select('#exportDashboardAmrHitsDonutPNG').on('click', function(){
    dashboardAmrDonutExport("dashboardAmrHitsDonutPlot","amrHitsDonutLegend");
    var date = getDate() + "_" + getTime();
    var outputFilename = currentDashboardSampleName + "_amr_donut_lca_" + lcaAbundanceDashboard + "_" + date;
    save_as_raster_with_style('mergedAmrDonut','/css/dashboardAmrDonut.css',outputFilename,2,'png',false,'merged-div');
  });

  d3.select('#exportDashboardAmrHitsDonutJPG').on('click', function(){
    dashboardAmrDonutExport("dashboardAmrHitsDonutPlot","amrHitsDonutLegend");
    var date = getDate() + "_" + getTime();
    var outputFilename = currentDashboardSampleName + "_amr_donut_lca_" + lcaAbundanceDashboard + "_" + date;
    save_as_raster_with_style('mergedAmrDonut','/css/dashboardAmrDonut.css',outputFilename,2,'jpg',false,'merged-div');
  });


  d3.select('#exportTaxaDonutJPG').on('click', function(){
    dashboardTaxaDonutExport();
    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_");
    var outputFilename = currentDashboardSampleName + "_" + levelSelected + "_taxa_donut_lca_" + lcaAbundanceDashboard + "_" + date;
    save_as_raster_with_style('mergedTaxaDonut','/css/dashboardTaxaDonut.css',outputFilename,2,'jpg',false,'merged-div');
  });

  d3.select('#exportTaxaDonutPNG').on('click', function(){
    dashboardTaxaDonutExport();
    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_");
    var outputFilename = currentDashboardSampleName + "_" + levelSelected + "_taxa_donut_lca_" + lcaAbundanceDashboard + "_" + date;
    save_as_raster_with_style('mergedTaxaDonut','/css/dashboardTaxaDonut.css',outputFilename,2,'png',false,'merged-div');
  });

  d3.select('#exportTaxaDonutSVG').on('click', function(){
    dashboardTaxaDonutExport();
    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_");
    var outputFilename = currentDashboardSampleName + "_" + levelSelected + "_taxa_donut_lca_" + lcaAbundanceDashboard + "_" + date;
    save_as_svg_with_style('mergedTaxaDonut','/css/dashboardTaxaDonut.css',outputFilename,false,'merged-div');
  });

  d3.select('#exportTaxaTreeSVG').on('click', function(){

    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_");
    var outputFilename = currentDashboardSampleName + "_" + levelSelected + "_tree_lca_" + lcaAbundanceDashboard + "_" + date;
    var exportSVG = $("#dashboardTreeSVG")[0];
    var exportSVGWidth = exportSVG.getBBox().width + 200;
    $(exportSVG).attr('width',exportSVGWidth);

    save_as_svg_with_style('dashboardTreeSVG','/css/dashboardTree.css',outputFilename,true);
  });

  d3.select('#exportTaxaTreePNG').on('click', function(){

    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_");
    var outputFilename = currentDashboardSampleName + "_" + levelSelected + "_tree_lca_" + lcaAbundanceDashboard + "_" + date;
    var exportSVG = $("#dashboardTreeSVG")[0];
    var exportSVGWidth = exportSVG.getBBox().width + 200;
    $(exportSVG).attr('width',exportSVGWidth);

    save_as_raster_with_style('dashboardTreeSVG','/css/dashboardTree.css',outputFilename,2,'png',true);
  });

  d3.select('#exportTaxaTreeJPG').on('click', function(){

    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_");
    var outputFilename = currentDashboardSampleName + "_" + levelSelected + "_tree_lca_" + lcaAbundanceDashboard + "_" + date;
    var exportSVG = $("#dashboardTreeSVG")[0];
    var exportSVGWidth = exportSVG.getBBox().width + 200;
    $(exportSVG).attr('width',exportSVGWidth);

    save_as_raster_with_style('dashboardTreeSVG','/css/dashboardTree.css',outputFilename,2,'jpg',true);
  });

  d3.select('#exportTreeMapSVG').on('click', function(){

    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_");
    var outputFilename = currentDashboardSampleName + "_" + levelSelected + "_treemap_lca_" + lcaAbundanceDashboard + "_" + date;
    var exportSVG = $("#treeMapSvg");
    var exportSVGWidth = exportSVG.width();
    $(exportSVG).attr('width',exportSVGWidth);

    save_as_svg_with_style('treeMapSvg','/css/dashboardTreeMap.css',outputFilename,true);
  });

  d3.select('#exportTreeMapPNG').on('click', function(){

    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_");
    var outputFilename = currentDashboardSampleName + "_" + levelSelected + "_treemap_lca_" + lcaAbundanceDashboard + "_" + date;
    var exportSVG = $("#treeMapSvg");
    var exportSVGWidth = exportSVG.width();
    $(exportSVG).attr('width',exportSVGWidth);

    save_as_raster_with_style('treeMapSvg','/css/dashboardTreeMap.css',outputFilename,2,'png',true);
  });

  d3.select('#exportTreeMapJPG').on('click', function(){

    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_");
    var outputFilename = currentDashboardSampleName + "_" + levelSelected + "_treemap_lca_" + lcaAbundanceDashboard + "_" + date;
    var exportSVG = $("#treeMapSvg");
    var exportSVGWidth = exportSVG.width();
    $(exportSVG).attr('width',exportSVGWidth);

    save_as_raster_with_style('treeMapSvg','/css/dashboardTreeMap.css',outputFilename,2,'jpg',true);
  });


// --- Sankey exports ---
d3.select('#exportSankeySVG').on('click', function () {
  var date = getDate() + "_" + getTime();
  var levelSelected = (taxonomicRankSelectedText || "all_levels")
                        .toLowerCase().replace(" ", "_");
  var outputFilename = currentDashboardSampleName + "_" + levelSelected +
                       "_sankey_lca_" + lcaAbundanceDashboard + "_" + date;

  var $svg = $("#sankeySvg");
  var w = $svg.width();               // fix width so export matches what you see
  $svg.attr('width', w);

  save_as_svg_with_style('sankeySvg', '/css/dashboardSankey.css',
                         outputFilename, true /* inline fonts/width fix */);
});

d3.select('#exportSankeyPNG').on('click', function () {
  var date = getDate() + "_" + getTime();
  var levelSelected = (taxonomicRankSelectedText || "all_levels")
                        .toLowerCase().replace(" ", "_");
  var outputFilename = currentDashboardSampleName + "_" + levelSelected +
                       "_sankey_lca_" + lcaAbundanceDashboard + "_" + date;

  var $svg = $("#sankeySvg");
  var w = $svg.width();
  $svg.attr('width', w);

  save_as_raster_with_style('sankeySvg', '/css/dashboardSankey.css',
                            outputFilename, 2 /* scale */,
                            'png', true /* width fix */);
});

d3.select('#exportSankeyJPG').on('click', function () {
  var date = getDate() + "_" + getTime();
  var levelSelected = (taxonomicRankSelectedText || "all_levels")
                        .toLowerCase().replace(" ", "_");
  var outputFilename = currentDashboardSampleName + "_" + levelSelected +
                       "_sankey_lca_" + lcaAbundanceDashboard + "_" + date;

  var $svg = $("#sankeySvg");
  var w = $svg.width();
  $svg.attr('width', w);

  save_as_raster_with_style('sankeySvg', '/css/dashboardSankey.css',
                            outputFilename, 2 /* scale */,
                            'jpg', true /* width fix */);
});





  d3.select('#exportAccumulationSVG').on('click', function(){
    dashboardAccumulationExport();
    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_");
    var outputFilename = currentDashboardSampleName + "_" + levelSelected + "_accumulation_" + lcaAbundanceDashboard + "_" + date;
    save_as_svg_with_style('mergedAccumulationPlot','/css/rarefactionCompare.css',outputFilename,false,'merged-div');
  });

  d3.select('#exportAccumulationPNG').on('click', function(){
    dashboardAccumulationExport();
    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_");
    var outputFilename = currentDashboardSampleName + "_" + levelSelected + "_accumulation_" + lcaAbundanceDashboard + "_" + date;
    save_as_raster_with_style('mergedAccumulationPlot','/css/rarefactionCompare.css',outputFilename,2,'png',false,'merged-div');
  });

  d3.select('#exportAccumulationJPG').on('click', function(){
    dashboardAccumulationExport();
    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_");
    var outputFilename = currentDashboardSampleName + "_" + levelSelected + "_accumulation_" + lcaAbundanceDashboard + "_" + date;
    save_as_raster_with_style('mergedAccumulationPlot','/css/rarefactionCompare.css',outputFilename,2,'jpg',false,'merged-div');
  });


  $("#reportGenerator").click(function() {
    var element = $('#response')[0];
    var opt = {
      filename:     'MARTi_dashboard.pdf',
      image:        { type: 'jpeg', quality: 0.98 },
      html2canvas:  { scale:2,
        windowWidth: 800
      },
      jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };
    html2pdf(element, opt);
  });

  var dateTime = getDate() + "_" + getTime();

$("#taxaTableAndDonutRow").hide();
$("#donutRow").hide();
$("#taxaTreeRow").hide();
$("#treeMapRow").hide();
$("#sankeyPlotRow").hide();


$('input.toggle-vis').on('click', function (e) {
    // e.preventDefault();
    // Get the column API object
    let column = dashboardAmrTable.column($(this).attr('data-column'));
    // Toggle the visibility
    column.visible(!column.visible());
});

$("#dashboardSampleNameEdit").on("click", function() {
  $("#dashboardSampleNameInput").show();
  $("#dashboardSampleName").hide();
  $("#dashboardSampleNameInput").focus();
});

$("#dashboardSampleNameInput").on("blur", function() {

  $("#dashboardSampleNameInput").hide();
  $("#dashboardSampleName").show();
  $("#dashboardSampleName").text(dashboardSampleNameUserInput);
});


$("#dashboardSampleNameInput").on('input', function(){

    var inputName = $("#dashboardSampleNameInput").val();
    var placeholder = $("#dashboardSampleNameInput").attr('placeholder');
    var setId;
    if (inputName != ""){
        setId = inputName;
    } else {
        setId = placeholder;
    }

    dashboardSampleNameUserInput = setId;

    socket.emit('update-sample-name-request',{
      clientId: uuid,
      newId: setId,
      pathRun: dashboardSampleData.pathRun,
      pathName: dashboardSampleData.pathName,
      originalId: placeholder
    });
  });

  if (restrictedMode){
      $("#dashboardSampleNameEdit").hide();
  }

  toggleAlertsDropdown();


};

function prepareSampleNameInput(data){

  $("#dashboardSampleNameInput").val(data.id);
  if(data.hasOwnProperty("originalId")){
    $("#dashboardSampleNameInput").attr('placeholder', data.originalId);
  } else {
    $("#dashboardSampleNameInput").attr('placeholder', data.id);
  }
}

socket.on('abundance-options-response', function(data) {
  if (data.page !== 'dashboard' || currentPage !== 'Dashboard') return;
  var previous = lcaAbundanceDashboard;
  lcaAbundanceDashboard = updateMinimumAbundanceButtons(
    '#minimumAbundanceButtonDashboard', data.lcas, lcaAbundanceDashboardUnformatted
  );
  if (!lcaAbundanceDashboard) return;
  lcaAbundanceDashboardUnformatted = $('#minimumAbundanceButtonDashboard>button.active').text();
  if (previous !== lcaAbundanceDashboard) {
    socket.emit('dashboard-tree-request', { clientId: uuid, lca: 'lca_' + lcaAbundanceDashboard });
    socket.emit('dashboard-accumulationChart-request', {
      clientId: uuid, rank: taxonomicRankSelectedTextLowerCase, lca: 'lca_' + lcaAbundanceDashboard
    });
  }
});

var taxonomicRankSelected = 10;
var taxonomicRankSelectedDashboardText = "All Levels";
var plotLevelSelectedDashboardText = "Read count";
var plotLevelSelectedDashboardId = "read";
var plotLevelSelectedDashboardTreeName = "tree";
var plotLevelSelectorChanged = true;

var plotLevelSelectorDashboardObject = {
  read: {
    prefix: "Read",
    treeName: "tree"
  },
  base: {
    prefix: "Base",
    treeName: "treeYield"
  }
};

var taxonomicRankChanged = false;
var dashboardSampleName;
var dashboardSampleRunId;
var newTreeData;
var dashboardSampleData;
var dashboardAccumulationDataAvailable = false;

var lcaAbundanceDashboard = "0.1";
var lcaAbundanceDashboardUnformatted = "0.1%";

var dashboardSampleNameUserInput;

socket.on('dashboard-meta-response', function(data) {

  if (data.sample.hasOwnProperty("uuid")){
    let uuidAddress = "/sample/" + data.sample.uuid;
    window.history.pushState(null, document.title, uuidAddress);
  } else {
    window.history.pushState(null, document.title, "/");
  }

  dashboardSampleData = data.sample;
  if (typeof taxonomyDataTable !== 'undefined' && taxonomyDataTable) {
    // Read stats cells are judged against the sample's own values, and which columns can be shown
    // depends on which values the sample has
    applyReadStatsColumnVisibility(false);
    taxonomyDataTable.rows().invalidate().draw(false);
  }
  let martiVersion = data.meta.martiVersion;

  $("#dashboardSampleName").text(dashboardSampleData.id);

  prepareSampleNameInput(dashboardSampleData);

  $("#dashboardInfoCardBarcode").text(formatBarcodeLabel(dashboardSampleData.barcode));

  $("#dashboardInfoCardEngineVersion").text(martiVersion);
  $("#dashboardInfoCardPipeline").text(dashboardSampleData.analysis.pipeline);

  $("#dashboardInfoCardMartiStatus").text(dashboardSampleData.martiStatus);

  $("#dashboardInfoCardReadsSequenced").text(thousandsSeparators(dashboardSampleData.readsPassBasecall));

  $("#dashboardInfoCardReadsClassified").text(thousandsSeparators(dashboardSampleData.readsWithClassification));

  $("#dashboardInfoCardYieldBasecalled").text(totalYieldFormatter(dashboardSampleData.yieldBases));

  let classifiedYield = "-";
  if (dashboardSampleData.hasOwnProperty("classifiedYield")){
    classifiedYield = totalYieldFormatter(parseInt(dashboardSampleData.classifiedYield));
  }

  $("#dashboardInfoCardYieldClassified").text(classifiedYield);

  let readsUnclassified = dashboardSampleData.readsAnalysed - dashboardSampleData.readsWithClassification;

  $("#dashboardInfoCardReadsUnclassified").text(thousandsSeparators(readsUnclassified));

  let classificationDb;
  let dbPath = dashboardSampleData.analysis.classification.database;
  let dbPathSegments = dbPath.split('/');
  if (dbPathSegments.length > 1){
    classificationDb = dbPathSegments.pop() || dbPathSegments.pop();
  } else {
    classificationDb = "-";
  }

  $("#dashboardInfoCardDatabase").text(classificationDb);
  centrifugeClassification = false;
  if (dashboardSampleData.analysis.classification.algorithm !== "BlastLCA") {
    centrifugeClassification = true;
    $("#dashboardAmrDonutRow").hide();
  }

  plotReadsDonut(dashboardSampleData);

});

var centrifugeClassification = false;

var root;
var globDonutData;
var treeMapDataRaw;
var treeMapData;

var treeDataBoth;
var treeDataBoth2;
var dashboardTaxonomyScopeEmpty = false;

socket.on('dashboard-tree-response', function(data) {

  treeDataBoth = data.treeData;
  treeDataBoth2 = data.treeData2;

  if(treeDataBoth.hasOwnProperty("treeYield")){
    $("#plotLevelSelectorMenu > a[data-id='base']").show();
  } else {
    $("#plotLevelSelectorMenu > a[data-id='base']").hide();
  }

  if ($("#awaitingAnalysisCard").is(":visible")) {
    $("#taxaTableAndDonutRow").show();
    $("#donutRow").show();
    $("#taxaTreeRow").show();
    $("#sankeyPlotRow").show();
    $("#treeMapRow").show();
    $("#awaitingAnalysisCard").hide();
  }

  if (dashboardSampleName !== data.id || dashboardSampleRunId !== data.run) {
    hideGenomeSpreadPanel();
  } else if (genomeSpreadShownTaxon) {
    requestGenomeSpread(genomeSpreadShownTaxon.taxid, genomeSpreadShownTaxon.name);
  }
  dashboardSampleName = data.id;
  dashboardSampleRunId = data.run;

  treeMapDataRaw = JSON.parse(JSON.stringify(treeDataBoth));

  redrawDashboardTaxonomy();
});

function redrawDashboardTaxonomy() {
  switchDataAbundanceLevel(plotLevelSelectedDashboardTreeName);

  newTreeData = true;
  plotLevelSelectorChanged = true;
  treeUpdate(root);
  updateSankeyFromActiveTree();
  treeMapUpdate(treeMapData);
  globUpdate(globDonutData);
  newTreeData = false;
  plotLevelSelectorChanged = false;
}


// Signature of the alerts last shown, so the bell is only highlighted when something changes
var lastAlertsSignature = null;

function escapeAlertHtml(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

socket.on('dashboard-alerts-response', function(data) {

  var alertsDropdown = $(".dropdown-list"); // The dropdown container
  var alertsDropdownHeader = $("#alertsDropdownHeader");
  
  // Clear existing alerts before adding new ones
  alertsDropdown.find(".dropdown-item").not("#alertsDropdownHeader").remove(); 

  if (!data.alerts || data.alerts.length === 0) {
      // No alerts available, show the "No alerts" message
      alertsDropdown.append(`
          <a class="dropdown-item text-center small text-gray-500" href="#">No alerts</a>
      `);
      lastAlertsSignature = '';
      return;
  }

  var alertsSignature = data.alerts.map(a => [a.code || '', a.content, a.count || 1, a.time].join('|')).join('\n');
  var alertsChanged = (alertsSignature !== lastAlertsSignature);
  lastAlertsSignature = alertsSignature;

      // Sort alerts by date in descending order (most recent first)
      data.alerts.sort((a, b) => new Date(b.time) - new Date(a.time));

  // Loop through alerts and populate the dropdown
  data.alerts.forEach(alert => {
      // let alertTypeClass = "bg-primary"; // Default color
      let alertTypeClass = "bg-secondary"; // Default color
      let alertIcon = "fas fa-file-alt"; // Default icon (neutral)

      // Determine alert icon & color based on type
      switch (alert.type) {
        case "success":
            alertTypeClass = "bg-success";
            alertIcon = "fas fa-check-circle";
            break;
        case "warning":
            alertTypeClass = "bg-warning";
            alertIcon = "fas fa-exclamation-circle";
            break;
        case "error":
            alertTypeClass = "bg-danger";
            alertIcon = "fas fa-exclamation-triangle";
            break;
        case "neutral":
        default:
            alertTypeClass = "bg-secondary";
            alertIcon = "fas fa-file-alt";
            break;
    }

      // Repeated alerts are merged by the engine and carry a count
      let countText = '';
      if (alert.count && alert.count > 1) {
          let firstSeen = alert.firstTime ? ` (first ${new Date(alert.firstTime).toLocaleString()})` : '';
          countText = ` &middot; <span class="badge badge-pill badge-light">&times;${escapeAlertHtml(alert.count)}</span>${escapeAlertHtml(firstSeen)}`;
      }

      let alertItem = `
          <a class="dropdown-item d-flex align-items-center" href="#">
              <div class="mr-3">
                  <div class="icon-circle ${alertTypeClass}">
                      <i class="${alertIcon} text-white"></i>
                  </div>
              </div>
              <div>
                  <div class="small text-gray-500">${new Date(alert.time).toLocaleString()}${countText}</div>
                  <span class="font-weight-bold">${escapeAlertHtml(alert.content)}</span>
              </div>
          </a>
      `;

      alertsDropdown.append(alertItem);
  });

  // Highlight the alerts icon only if the alerts have changed since last shown
  if (alertsChanged) {
      $("#alertBellCounter").show();
  }
});


function switchDataAbundanceLevel(treeName) {
  var group = selectedTaxonomicGroup;
  root = TaxonomicGroups.filterTree(treeDataBoth[treeName], group);
  treeMapData = TaxonomicGroups.filterTree(treeMapDataRaw[treeName], group);
  globDonutData = TaxonomicGroups.filterTree(treeDataBoth2[treeName], group);
  root.x0 = 0;
  root.y0 = 0;
  dashboardTaxonomyScopeEmpty = Boolean(group && !(Number(root.summedValue) || Number(root.summedYield)));
  $('#dashboardTaxonomyView').toggleClass('taxonomicGroupEmpty', dashboardTaxonomyScopeEmpty);
  $('#dashboardTaxonomicGroupEmpty').prop('hidden', !dashboardTaxonomyScopeEmpty)
    .text(group ? 'No ' + group + ' results at this LCA cutoff.' : '');
  $(taxonomyDataTable.column(5).header()).text(group ? '% within ' + group : '% of Analysed');
}

var readCountAtLevelMax;
var readCountAtLevelSum;
var newLeafNodes;


function spikeInBaseValues(d) {
    d._value = d.value;
    d._summedValue = d.summedValue;
    d.value = d.yield;
    d.summedValue = d.summedYield;
    if (d.children) {
      d.children.forEach(function(c){
          spikeInBaseValues(c);
        });
    } else if(d._children) {
      d._children.forEach(function(c){
          spikeInBaseValues(c);
        });
      }
};

function returnReadValues(d) {
    d.value = d._value;
    d.summedValue = d._summedValue;
    d._value = null;
    d._summedValue = null;
    if (d.children) {
      d.children.forEach(function(c){
          returnReadValues(c);
        });
    } else if(d._children) {
      d._children.forEach(function(c){
          returnReadValues(c);
        });
      }
};

function replacePlotLevelText() {
  if (plotLevelSelectedDashboardId == "read"){
    $("#selectedColumn > thead > tr > th:nth-child(4)").text("Read Count");
    $("#selectedColumn > thead > tr > th:nth-child(5)").text("Summed Count");
  } else {
    $("#selectedColumn > thead > tr > th:nth-child(4)").text("Bases (bp)");
    $("#selectedColumn > thead > tr > th:nth-child(5)").text("Summed bases (bp)");
  }

};

function toolTipValueFormat(id,value) {
  let formattedValue;
  if (id == "read") {
    formattedValue = thousandsSeparators(value);
  } else {
    let valueStripped = parseInt(value.toString().replace(/,/g, ""));
    formattedValue = totalYieldFormatter(valueStripped);
  }
  return formattedValue;
}

function plotLevelDataManipulation(selectedLevel,d){

  if(selectedLevel == "base"){
    spikeInBaseValues(d);
  } else {
    if(d.hasOwnProperty("_value")){
      returnReadValues(d);
    }
  }
}

function globUpdate(data) {
if (dashboardTaxonomyScopeEmpty) return;

if (plotLevelSelectorChanged) {
  plotLevelDataManipulation(plotLevelSelectedDashboardId,data);
}
updateDashboardDiversity();


var rootTotal = 0;
var unclassifiedTotal = 0;
var plottedNodesTotal = 0;

var donutLeaves = [];
var donutTaxaAtRank = [];
var donutUnclassifiedTaxaNode = {};

function taxaAtRank(d) {
  if (d.name == "root"){
    rootTotal = d.summedValue;
  }
    // if (plotLevelSelectedDashboardId == "read"){
    //   rootCount = d.summedValue;
    // } else {
    //   rootCount = d._summedValue;
    // }

    if (d.name == "unclassified"){
      donutUnclassifiedTaxaNode = d;
      unclassifiedTotal = d.summedValue;
      if (dashboardTaxaDonutUnclassified == "show"){
        donutTaxaAtRank.push(d);
      }
    } else if (d.rank < taxonomicRankSelected) {
    if(taxonomicRankSelected == 10){
        donutTaxaAtRank.push(d);
    };
    if (d.children) {
      d.children.forEach(function(c){
          taxaAtRank(c);
        });
    } else {
      donutLeaves.push(d.ncbiID);
    };
  } else if (d.rank == taxonomicRankSelected) {
    donutLeaves.push(d.ncbiID);
    donutTaxaAtRank.push(d);
  };



};
taxaAtRank(data);
updateGenomeSpreadColumn(treeHasGenomeSpread(data));



donutNodes = donutTaxaAtRank;

donutNodes.forEach(function(d) {
  if (donutLeaves.includes(d.ncbiID)){
    d.donutValue = d.summedValue;
  } else {
    d.donutValue = d.value;
  };
  d.percOfRootTotal = d.donutValue/rootTotal * 100;
});




var donutNodesWithHigherTaxa = [...donutNodes];

readCountAtLevelMax = d3.max(donutNodes, function(d) {return d.donutValue; });
readCountAtLevelSum = d3.sum(donutNodes, function(d) { return d.donutValue; });
levelMaxProportion = readCountAtLevelMax/readCountAtLevelSum * 100;

var donutHigherTaxaNodeValue = rootTotal - readCountAtLevelSum;
if (dashboardTaxaDonutUnclassified == "hide"){
  donutHigherTaxaNodeValue -= unclassifiedTotal;
  if (donutUnclassifiedTaxaNode.hasOwnProperty("name")){
      donutNodes.push(donutUnclassifiedTaxaNode);
  }
}

if (dashboardTaxaDonutHigherTaxaNode == "show" && donutHigherTaxaNodeValue > 0) {
  var donutHigherTaxaNode = {name: "Higher taxa", ncbiRank: "n/a", ncbiID: -5, donutValue: donutHigherTaxaNodeValue, percOfRootTotal:(donutHigherTaxaNodeValue/rootTotal * 100).toFixed(2)};
  donutNodesWithHigherTaxa.push(donutHigherTaxaNode);
}

donutUpdate(returnTopTaxa(donutNodesWithHigherTaxa));


  taxonomyDataTable.clear();
  dashboardReadStatsByTaxid = {};


  donutNodes.forEach(function(d) {

    // if (d.donutValue > 0) {
    // d.proportionClassifiedReads = d.donutValue/readCountAtLevelSum * 100;
    // let percOfRootTotal = (d.donutValue/rootTotal * 100).toFixed(2);


    if (d.ncbiID != 0 && typeof d.ncbiID !== "undefined" ) {
      var ncbiUrl = '<a href="https://www.ncbi.nlm.nih.gov/Taxonomy/Browser/wwwtax.cgi?mode=Info&id=' + d.ncbiID + '" target="_blank">'+ d.ncbiID +'</a>';
    } else {
      var ncbiUrl = '<a href="https://www.ncbi.nlm.nih.gov/Taxonomy' + '" target="_blank">'+ d.ncbiID +'</a>';
    }

    var rowID = d.name.replace(/ /g, "_").replace(/\./g, "_");

     var rs = d.readStats || null;
     if (rs && d.ncbiID != null) {
       dashboardReadStatsByTaxid[d.ncbiID] = rs;
     }
     var rowNode = taxonomyDataTable.row.add([d.name,ncbiUrl,d.ncbiRank,thousandsSeparators(d.value),thousandsSeparators(d.summedValue),d.percOfRootTotal.toFixed(2),d.genomeSpread || null,rs,rs,rs,rs]).node();
     rowNode.id = rowID;
     rowNode.setAttribute('data-taxid', d.ncbiID);
     rowNode.setAttribute('data-name', d.name);

 // };

});

taxonomyDataTable.draw(false);


// updateTaxTable()

};


var tableOpacityTransitionTime = 100;

function updateTaxTable(){



// tr = d3.select("#selectedColumn tbody").selectAll("tr")
//
//  tr.select(":nth-child(6)").each(function() {
//    if (this.childNodes.length > 1) {
//    }
//    else {
//
//      d3.select(this).append("svg")
//        .attr("height", 12)
//        .style("width", "100%")
//        .append("rect")
//          .attr("height", 12);
//    }
//  })
//
//         tr.select(":nth-child(6)")
//             .attr("class", "hidden-text")
//             .style("vertical-align", "middle")
//             .select("svg")
//               .attr("height", 12)
//               .style("width", "100%")
//               .select("rect")
//                 .attr("height", 12)
//                 .style("width", function(d) { return (this.parentNode.parentNode.textContent/levelMaxProportion) * 100 + "%"; })
//                 .on("mousemove", function(d) {
//              toolTipDiv.transition("donutSlice")
//                 .duration(0)
//                 .style("opacity", .95);
//
//
//              toolTipDiv.html("<h5 class='mb-0'>" + this.parentNode.parentNode.parentNode.firstChild.textContent +
//             "</h5><small class='text-gray-800'>" + this.parentNode.parentNode.parentNode.childNodes[1].textContent +
//              "</em></small><hr class='toolTipLine'/>" + plotLevelSelectorDashboardObject[plotLevelSelectedDashboardId].prefix + "s: " + toolTipValueFormat(plotLevelSelectedDashboardId,this.parentNode.parentNode.parentNode.childNodes[2].textContent) +
//              "<br/>" + plotLevelSelectorDashboardObject[plotLevelSelectedDashboardId].prefix + " %: " + Math.round((this.parentNode.parentNode.textContent*100))/100)
//                 .style("left", (tooltipPos(d3.event.pageX)) + "px")
//                 .style("top", (d3.event.pageY - 35) + "px");
//             })
//                 .on("mouseout", function(d) {
//                     toolTipDiv.transition()
//                         .duration(50)
//                         .style("opacity", 0);
//                 });
//
//                 tr.on("mouseover", function(d) {
//
//                             var rowTaxa = this.firstChild.textContent;
//                             var tempID = taxonomyDataTable.row(this).data()[4];
//                             var match = "ncbiID";
//                             if (tempID == "n/a"){
//                               tempID = x.label;
//                               match = "label";
//                             };
//
//                             d3.select("#dashboardTaxaDonutPlot").select(".slices").selectAll(".slice").filter(function(x) {
//                               var sliceID = x.data.ncbiID;
//                               var sliceMatch = "ncbiID";
//                               if (sliceID == "n/a"){
//                                 sliceID = x.data.label;
//                                 sliceMatch = "label";
//                               };
//
//                                 if (tempID != sliceID) {
//                                     d3.select(this).transition("donutSlice").duration(tableOpacityTransitionTime).style("opacity", "0.2");
//                                 };
//                             });
//
//
//                           }).on("mouseout", function(d) {
//                             var rowTaxa = this.firstChild.textContent;
//                             var tempID = taxonomyDataTable.row(this).data()[4];
//                             var match = "ncbiID";
//                             if (tempID == "n/a"){
//                               tempID = x.label;
//                               match = "label";
//                             };
//
//
//                             d3.select("#dashboardTaxaDonutPlot").select(".slices").selectAll(".slice").filter(function(x) {
//                               var sliceID = x.data.ncbiID;
//                               var sliceMatch = "ncbiID";
//                               if (sliceID == "n/a"){
//                                 sliceID = x.data.label;
//                                 sliceMatch = "label";
//                               };
//
//                                 if (tempID != sliceID) {
//                                     d3.select(this).transition("donutSlice").duration(tableOpacityTransitionTime).style("opacity", "1");
//                                 };
//                             });
//
//
//                           })

// updateTaxTableColors()



};


function updateTaxTableColors() {
  d3.selectAll("#selectedColumn tbody tr td rect").style("fill", function(d) {
    var ind = findWithAttr(sorted,"name",this.parentNode.parentNode.parentNode.firstChild.textContent);

    return ((ind < indexOfDonutOtherCategory()) || (indexOfDonutOtherCategory() == -1)) ? dashboardDonutColor(ind % dashboardColorIndex) : dashboardDonutColor((ind+1) % dashboardColorIndex);
  });

};


function pathHighlight(taxa,selected,toggle){
  var nodePath = [];
  node.filter(function(y){
    if(y.name == taxa) {
      thisNode = this;
      nodePath.push(y);
      p = y;
    }
  })
  while(p.parent) {
    p = p.parent;
    nodePath.push(p);
  }

if(toggle == true){

  treeLine.filter(function(d) {
    if(nodePath.indexOf(d.target) > -1) {
      if (d3.select(this).classed("treeLineToggled")){
        d3.select(this).classed("treeLineToggled", false);
        d3.select(this).classed("treeLineSelected", false);

        d3.select(thisNode).select("text").style("font-weight", "normal");

      }
      else{
        d3.select(this).classed("treeLineToggled", true);
        d3.select(this).classed("treeLineSelected", true);
        d3.select(thisNode).select("text").style("font-weight", "bold");
      }
    }
  })

  node.filter(function(d) {
  if(nodePath.indexOf(d) > -1) {
    if (d3.select(this).select("circle").classed("treeLineToggled")){
      d3.select(this).select("circle").classed("treeLineToggled", false);
      d3.select(this).select("circle").classed("treeLineSelected", false);
    }
    else {
      d3.select(this).select("circle").classed("treeLineToggled", true);
      d3.select(this).select("circle").classed("treeLineSelected", true);
    }
    }
  });

}
else {


  treeLine.filter(function(d) {
    if(nodePath.indexOf(d.target) > -1) {
      if (d3.select(this).classed("treeLineToggled")){
        d3.select(this).classed("treeLineSelected", true);


        d3.select(thisNode).select("text").style("font-weight", "bold");
      }
      else{
        d3.select(this).classed("treeLineSelected", selected);


        if(selected == true){
          d3.select(thisNode).select("text").style("font-weight", "bold");
        }
        else{
          d3.select(thisNode).select("text").style("font-weight", "normal");
        }

      }
    }
  })

  node.filter(function(d) {
  if(nodePath.indexOf(d) > -1) {
    if (d3.select(this).select("circle").classed("treeLineToggled")){
      d3.select(this).select("circle").classed("treeLineSelected", true);
    }
    else {
      d3.select(this).select("circle").classed("treeLineSelected", selected);
    }
    }
  });


}

d3.select(thisNode).select("rect")
.attr("x", function(d) { return d.children ? this.nextSibling.getBBox().x - 2 : this.nextSibling.getBBox().x - 2; })
.attr("y", function(d) { return this.nextSibling.getBBox().y - 0.5; })
.attr("width",function(d) { return this.nextSibling.getBBox().width + 4; })
.attr("height", function(d) { return this.nextSibling.getBBox().height + 1 ; });

}





function redrawDashboardPanel(panelId) {
  if (panelId === 'dashboardTreeSettings' && root) treeUpdate(root);
  if (panelId === 'dashboardTreeMapSettings' && treeMapData) treeMapUpdate(treeMapData);
  if (panelId === 'dashboardSankeySettings' && treeDataBoth) updateSankeyFromActiveTree();
  if (panelId === 'dashboardDonutSettings' && globDonutData) globUpdate(globDonutData);
  if (typeof dashboardAmrReponseData !== 'undefined' && dashboardAmrReponseData &&
      Array.isArray(dashboardAmrReponseData.geneList) && dashboardAmrReponseData.geneList.length) {
    if (panelId === 'dashboardAmrDonutSettings') plotAmrDonut(dashboardAmrReponseData);
    if (panelId === 'dashboardAmrHitsDonutSettings') plotAmrHitsDonut(dashboardAmrReponseData);
  }
}

function setDashboardView(view) {
  if (['Taxonomy', 'Diversity', 'Amr'].indexOf(view) === -1) return;
  if (typeof toolTipDiv !== 'undefined') toolTipDiv.interrupt().style('opacity', 0);
  ['Taxonomy', 'Diversity', 'Amr'].forEach(function(name) {
    var selected = name === view;
    $('#dashboard' + name + 'View').toggleClass('dashboardViewInactive', !selected)
      .attr('aria-hidden', String(!selected));
    $('#dashboard' + name + 'Tab').toggleClass('active', selected)
      .attr('aria-selected', String(selected));
  });
  $('#dashboardTaxonomyOptionsBar').prop('hidden', view === 'Amr');
  $('#dashboardTaxonomicGroupControl').prop('hidden', view !== 'Taxonomy');
  $('#dashboardSummaryRow').toggleClass('mt-5', view !== 'Amr').toggleClass('mt-3', view === 'Amr');
  requestAnimationFrame(function() {
    if (currentPage !== 'Dashboard') return;
    if (view === 'Taxonomy' && root) {
      treeUpdate(root);
      if (treeMapData) treeMapUpdate(treeMapData);
      updateSankeyFromActiveTree();
    } else if (view === 'Diversity' && dashboardAccumulationDataAvailable) {
      plotRarefactionCompare(rareData);
    } else if (view === 'Amr' && typeof dashboardAmrTable !== 'undefined') {
      dashboardAmrTable.columns.adjust();
    }
  });
}

function initialiseDashboardViews() {
  ['Taxonomy', 'Diversity', 'Amr'].forEach(function(name) {
    $('#dashboard' + name + 'Tab').off('.dashboardView').on('click.dashboardView', function() {
      setDashboardView(name);
    });
  });
  $('.dashboardSettingsButton').off('.dashboardSettings').on('click.dashboardSettings', function() {
    var panelId = this.getAttribute('aria-controls');
    var panel = $('#' + panelId);
    var open = panel.prop('hidden');
    panel.prop('hidden', !open);
    $(this).attr('aria-expanded', String(open));
    if (open) $('#' + panelId + 'Title').trigger('focus');
    requestAnimationFrame(function() { redrawDashboardPanel(panelId); });
  });
  $('.dashboardSettingsClose').off('.dashboardSettings').on('click.dashboardSettings', function() {
    var panel = $(this).closest('.dashboardPlotSettings');
    var panelId = panel.attr('id');
    panel.prop('hidden', true);
    var button = $('.dashboardSettingsButton[aria-controls="' + panelId + '"]');
    button.attr('aria-expanded', 'false').trigger('focus');
    requestAnimationFrame(function() { redrawDashboardPanel(panelId); });
  });
}

function resizeOptionsFullscreen() {



// new ResizeSensor($('#taxaTable'), function(){
// updateTaxTable()
//
// });

  plotLevelSelectedDashboardText = "Read count";
  plotLevelSelectedDashboardId = "read";
  plotLevelSelectorChanged = true;
  plotLevelSelectedDashboardTreeName = "tree";

  $('#plotLevelSelectorDashboard').text(plotLevelSelectedDashboardText);

  $('#plotLevelSelectorMenu a.rank:contains(' + plotLevelSelectedDashboardText + ')').addClass("active");
  replacePlotLevelText();

  // $('#plotLevelSelectorMenu').on( 'click', 'a.rank', function () {
  //         if ( $(this).hasClass('active') ) {

  //         }
  //         else {
  //           $('#plotLevelSelectorMenu a.rank').removeClass('active');
  //           plotLevelSelectedDashboardText = this.textContent;
  //           plotLevelSelectedDashboardId = $(this).data('id');
  //           $('#plotLevelSelectorDashboard').text(plotLevelSelectedDashboardText);
  //           $(this).addClass('active');
  //           plotLevelSelectedDashboardTreeName = plotLevelSelectorDashboardObject[plotLevelSelectedDashboardId]["treeName"];
  //           // if (plotLevelSelectedDashboardId == "read"){
  //           //   treeData = data.treeData.tree;
  //           //   globDonutData = data.treeData2.tree;
  //           // } else {
  //           //   treeData = data.treeData.treeYield;
  //           //   globDonutData = data.treeData2.treeYield;
  //           // }
  //           switchDataAbundanceLevel(plotLevelSelectedDashboardTreeName);
  //           replacePlotLevelText();
  //           plotLevelSelectorChanged = true;
  //           taxonomicRankChanged = true;
  //           globUpdate(globDonutData);
  //           treeUpdate(root);
  //           sankeyResetTopNOnNextBuild = true;
  //           updateSankeyFromActiveTree();
  //           treeMapUpdate(treeMapData);
  //           plotLevelSelectorChanged = false;
  //           taxonomicRankChanged = false;
  //         }
  //   });

  $('#plotLevelSelectorMenu')
  .off('click.plotlevel')
  .on('click.plotlevel', 'a.rank', function () {
    if ($(this).hasClass('active')) return;

    $('#plotLevelSelectorMenu a.rank').removeClass('active');
    $(this).addClass('active');

    plotLevelSelectedDashboardText = this.textContent;
    plotLevelSelectedDashboardId   = $(this).data('id');
    $('#plotLevelSelectorDashboard').text(plotLevelSelectedDashboardText);

    // set the tree name for this plot level ("tree" or "treeYield")
    plotLevelSelectedDashboardTreeName =
      plotLevelSelectorDashboardObject[plotLevelSelectedDashboardId].treeName;

    replacePlotLevelText();
    sankeyResetTopNOnNextBuild = true;
    redrawDashboardTaxonomy();
    if (dashboardAccumulationDataAvailable && typeof rareData !== 'undefined') plotRarefactionCompare(rareData);
  });



    $('#taxonomicLevelSelectorDashboard').text(taxonomicRankSelectedDashboardText);
    taxonomicRankSelectedText = taxonomicRankSelectedDashboardText;


      taxonomicRankSelectedTextLowerCase = taxonomicRankSelectedText.toLowerCase().replace(" ", "");

  $('#taxonomicLevelSelectorMenu a.rank:contains(' + taxonomicRankSelectedDashboardText + ')').addClass("active");


$('#taxonomicLevelSelectorMenu').on( 'click', 'a.rank', function () {
        if ( $(this).hasClass('active') ) {

        }
        else {
            $('#taxonomicLevelSelectorMenu a.rank').removeClass('active');
            taxonomicRankSelectedDashboardText = this.textContent;
            taxonomicRankSelectedText = taxonomicRankSelectedDashboardText;

              taxonomicRankSelectedTextLowerCase = taxonomicRankSelectedText.toLowerCase().replace(" ", "");


            $('#taxonomicLevelSelectorDashboard').text(taxonomicRankSelectedText);
            $(this).addClass('active');
            taxonomicRankSelected = taxonomicLevelDict[taxonomicRankSelectedDashboardText];
            taxonomicRankChanged = true;
            treeUpdate(root);
            if(taxonomicRankSelectedDashboardText == "Domain"){
              $("#dashboardTreeMapColourBy").prop("selectedIndex",1);
              dashboardTreeMapColourBy = $("#dashboardTreeMapColourBy").val();
              treeMapUpdate(treeMapData);
            } else {
              $("#dashboardTreeMapColourBy").prop("selectedIndex",0);
              dashboardTreeMapColourBy = $("#dashboardTreeMapColourBy").val();
              treeMapUpdate(treeMapData);
            }
            taxonomicRankChanged = false;



            // After taxonomicRankSelected is set…
            if (sankeyVisibleCols && sankeyVisibleCols.hasOwnProperty(taxonomicRankSelected)) {
              if (!sankeyVisibleCols[taxonomicRankSelected]) {
                sankeyVisibleCols[taxonomicRankSelected] = true;
                // reflect in UI so the checkbox shows as checked
                d3.selectAll(".sankey-col-toggle")
                  .filter(function(){ return +this.value === taxonomicRankSelected; })
                  .property("checked", true);
              }
            }

            sankeyResetTopNOnNextBuild = true;
            // Now refresh the Sankey too
            if (typeof updateSankeyFromActiveTree === "function") {
              updateSankeyFromActiveTree();
            }



            globUpdate(globDonutData);
            socket.emit('dashboard-accumulationChart-request',{
              clientId: uuid,
              rank:taxonomicRankSelectedTextLowerCase,
              lca: "lca_"+lcaAbundanceDashboard
            });

        }

});

$('#minimumAbundanceButtonDashboard').on( 'click', 'button', function () {
        if ( $(this).hasClass('active') ) {


        }
        else {
            $('#minimumAbundanceButtonDashboard>button').removeClass('active');
            $(this).addClass('active');
            sankeyResetTopNOnNextBuild = true;
            lcaAbundanceDashboardUnformatted = this.textContent;
            lcaAbundanceDashboard = lcaFormat(this.textContent.slice(0, -1));
            socket.emit('dashboard-tree-request',{
              clientId: uuid,
              lca: "lca_"+lcaAbundanceDashboard
            });
            socket.emit('dashboard-accumulationChart-request',{
              clientId: uuid,
              rank:taxonomicRankSelectedTextLowerCase,
              lca: "lca_"+lcaAbundanceDashboard
            });
        }

});

$('#minimumAbundanceButtonDashboard>button').removeClass('active');

$("#minimumAbundanceButtonDashboard>button").filter(function() {
    return $(this).text() == lcaAbundanceDashboardUnformatted;
}).addClass("active");

$("#accumulationChartRow").hide();
$("#dashboardAmrTableRow").hide();
$("#dashboardAmrDonutRow").hide();
$("#dashboardAmrHitsDonutRow").hide();


fullScreenIconStart();

};

socket.on('alerts-update-available', function() {

  socket.emit('dashboard-alerts-request', {
      clientId: uuid
  });
});


socket.on('tree-update-available', request => {
  if(currentPage=="Dashboard") {
    socket.emit('dashboard-tree-request',{
      clientId: uuid,
      lca: "lca_"+lcaAbundanceDashboard
    });
  };
});

socket.on('dashboard-accumulationChart-response', function(data, selection) {
  if (currentPage === 'Dashboard' && Array.isArray(data) &&
      (!selection || (selection.rank === taxonomicRankSelectedTextLowerCase &&
        selection.lca === 'lca_' + lcaAbundanceDashboard))) {
    $("#accumulationChartRow").css('display', 'flex');
    if (!dashboardAccumulationDataAvailable) {
      initialiseCompareAccumulation();
      dashboardAccumulationDataAvailable = true;
    }
    rareData = data;
    plotRarefactionCompare(rareData);
  }

});

socket.on('accumulation-update-available', request => {
  if (currentPage == "Dashboard") {
    socket.emit('dashboard-accumulationChart-request',{
      clientId: uuid,
      rank:taxonomicRankSelectedTextLowerCase,
      lca: "lca_"+lcaAbundanceDashboard
    });
  };
});



socket.on('dashboard-dashboardAmrTable-response', function(data) {
    if (currentPage !== 'Dashboard') return;
    dashboardAmrReponseData = data;
    var hasAmrResults = Array.isArray(data.geneList) && data.geneList.length > 0;
    $('#dashboardAmrEmpty').toggle(!hasAmrResults);
    $('#dashboardAmrTableRow').toggle(hasAmrResults);

    updateAmrTable(dashboardAmrReponseData);

    if (hasAmrResults){
      $('#dashboardAmrDonutRow').toggle(!centrifugeClassification);
      $('#dashboardAmrHitsDonutRow').show();
      plotAmrDonut(dashboardAmrReponseData);
      plotAmrHitsDonut(dashboardAmrReponseData);
    } else {
      $('#dashboardAmrDonutRow, #dashboardAmrHitsDonutRow').hide();
    }

  });

  socket.on('amr-update-available', request => {
    if (currentPage === 'Dashboard') {
      socket.emit('dashboard-dashboardAmrTable-request', { clientId: uuid });
    }
  });



var dashboardAmrTableChunkSelected = 10;
var dashboardAmrTableChunkTotal = 10;


function firstAmrTableRun() {

    d3.selectAll("input[name='dashboardAmrTableChunk']").property("value",dashboardAmrTableChunkSelected);


  d3.selectAll("input[name='dashboardAmrTableChunk']").on("input", function(){
    var chunkSelected = d3.select(this).property("value");
    d3.selectAll("input[name='dashboardAmrTableChunk']").property("value",chunkSelected);
    d3.selectAll(".dashboard-amr-chunk-value").text(chunkSelected+"/"+dashboardAmrTableChunkTotal);
    d3.selectAll(".dashboard-amr-chunk-time").text(dashboardAmrTableChunkTime[chunkSelected]);
  });

  d3.selectAll("input[name='dashboardAmrTableChunk']").on("change", function(){
    dashboardAmrTableChunkSelected = parseInt(d3.select(this).property("value"));
    updateAmrTable(dashboardAmrReponseData);
    if (dashboardAmrReponseData["geneList"].length > 0){
      plotAmrDonut(dashboardAmrReponseData);
      plotAmrHitsDonut(dashboardAmrReponseData);
    }

  });

}


function updateAmrTable(amrData){


  dashboardAmrTableChunkTotal = amrData.currentChunk;
  dashboardAmrTableChunkTime = amrData.chunkTime;

d3.selectAll("input[name='dashboardAmrTableChunk']").property("max", parseInt(dashboardAmrTableChunkTotal));

if(amrTableInitiated == false){
  dashboardAmrTableChunkSelected = dashboardAmrTableChunkTotal;
  firstAmrTableRun();
}

amrTableInitiated = true;


d3.selectAll(".dashboard-amr-chunk-value").text(dashboardAmrTableChunkSelected+"/"+dashboardAmrTableChunkTotal);
d3.selectAll(".dashboard-amr-chunk-time").text(dashboardAmrTableChunkTime[dashboardAmrTableChunkSelected]);


  for (const gene of amrData.geneList){


      if (gene.count.hasOwnProperty(dashboardAmrTableChunkSelected)) {
        var totalCountAtChunk = gene.count[dashboardAmrTableChunkSelected];
      } else {
        var highestChunk = 0;
        for (const [chunk, count] of Object.entries(gene.count)) {
          if (chunk < dashboardAmrTableChunkSelected) {
            var highestChunk = chunk;
          } else {
            break;
          }
        }
        var totalCountAtChunk = gene.count[highestChunk];
      }

      gene.totalGeneCount = totalCountAtChunk;

      if (gene.averageAccuracy.hasOwnProperty(dashboardAmrTableChunkSelected)) {
        var averageAccuracyAtChunk = gene.averageAccuracy[dashboardAmrTableChunkSelected];
      } else {
        var highestChunk = 0;
        for (const [chunk, accuracy] of Object.entries(gene.averageAccuracy)) {
          if (chunk < dashboardAmrTableChunkSelected) {
            var highestChunk = chunk;
          } else {
            break;
          }
        }
        var averageAccuracyAtChunk = gene.averageAccuracy[highestChunk];
      }

      gene.averageAccuracyAtChunk = averageAccuracyAtChunk;

    gene.speciesCounts = [];
    gene.plasmidCounts = [];

    if (Array.isArray(gene.species)){
      for (const species of gene.species) {
        var counts = species.chunkCounts;
        var speciesCountAtChunk = 0;

        if (counts.hasOwnProperty(dashboardAmrTableChunkSelected)) {
          speciesCountAtChunk = counts[dashboardAmrTableChunkSelected];
        } else {
          var highestChunk = 0;
          for (const [chunk, count] of Object.entries(counts)) {
            if (chunk < dashboardAmrTableChunkSelected) {
              var highestChunk = chunk;
            } else {
              break;
            }
          }
          if (highestChunk !== 0){
            speciesCountAtChunk = counts[highestChunk];
          }
        }

        if (speciesCountAtChunk !== 0) {
          gene.speciesCounts.push(species.name+" ("+speciesCountAtChunk+")");
        }

        if (species.hasOwnProperty("chunkPlasmidCounts")){
          var plasmidCountAtChunk = getCountAtChunk(species.chunkPlasmidCounts);
          if (plasmidCountAtChunk !== 0) {
            gene.plasmidCounts.push(species.name+" ("+plasmidCountAtChunk+")");
          }
        }


      }

    } else {
      for (const [species, counts] of Object.entries(gene.species)) {
        var speciesCountAtChunk = 0;
        if (counts.hasOwnProperty(dashboardAmrTableChunkSelected)) {
          speciesCountAtChunk = counts[dashboardAmrTableChunkSelected];
        } else {
          var highestChunk = 0;
          for (const [chunk, count] of Object.entries(counts)) {
            if (chunk < dashboardAmrTableChunkSelected) {
              var highestChunk = chunk;
            } else {
              break;
            }
          }
          if (highestChunk !== 0){
            speciesCountAtChunk = counts[highestChunk];
          }
        }

        if (speciesCountAtChunk !== 0) {
          gene.speciesCounts.push(species+" ("+speciesCountAtChunk+")");
        }

      }
    }


    sortCounts(gene.speciesCounts);
    sortCounts(gene.plasmidCounts);

    if (gene.plasmidCounts.length == 0 ){
      gene.plasmidCounts.push("n/a")
    }

  };





  dashboardAmrTable.clear();

    for (const gene of amrData.geneList) {
      if (gene.totalGeneCount > 0) {
        var aroNum = gene.cardId.split(":")[1];
        var cardUrl = '<a href="https://card.mcmaster.ca/aro/' + aroNum + '" target="_blank">'+ aroNum +'</a>';

       amrListCurrent.push(gene.name);

       var resMech = "n/a";
       var geneFam = "n/a";
       var drugClass = "n/a";
       if(gene.hasOwnProperty("shortName")){
         resMech = gene.resistanceMechanism;
         geneFam = gene.geneFamily;
         drugClass = gene.drugClass.replaceAll(";","; ");
       }

       dashboardAmrTable.row.add([gene.name,cardUrl,gene.totalGeneCount,gene.speciesCounts.join(", "),gene.plasmidCounts.join(", "),gene.averageAccuracyAtChunk,gene.description,resMech,geneFam,drugClass]);
    };
   };

  dashboardAmrTable.draw(false);

  if (centrifugeClassification) {

    if ($('#dashboardAmrTableColCheckbox1').is(':checked')) {
    $('#dashboardAmrTableColCheckbox1').click();
    }
    if ($('#dashboardAmrTableColCheckbox2').is(':checked')) {
    $('#dashboardAmrTableColCheckbox2').click();
    }

    $('#dashboardAmrTableColCheckbox1').prop('disabled', true);
    $('#dashboardAmrTableColCheckbox2').prop('disabled', true);
  } else {
    $('#dashboardAmrTableColCheckbox1').prop('disabled', false);
    $('#dashboardAmrTableColCheckbox2').prop('disabled', false);
  }

  };

  function sortCounts(array) {
    var regExp = /\(([^)]*)\)[^(]*$/;
    array.sort(function(a, b) {
      var countA = parseInt(regExp.exec(a)[1]);
      var countB = parseInt(regExp.exec(b)[1]);
      if (countA > countB) {
        return -1;
      } else if (countA < countB) {
        return 1;
      }
      return 0;
    });
  }

  // function prepareAmrInfoModal(data){
  //
  //   var aroNum = data.cardId.split(":")[1];
  //
  //   $("#amrInfoGeneName").text(data.name);
  //   $("#amrInfoAccession").text(aroNum);
  //
  //   if(data.hasOwnProperty("shortName")) {
  //     $("#amrInfoShortName").text(data.shortName);
  //     $("#amrInfoGeneFamily").text(data.geneFamily);
  //     $("#amrInfoDrugClass").text(data.drugClass.replaceAll(";","; "));
  //     $("#amrInfoResMech").text(data.resistanceMechanism);
  //   } else {
  //     $("#amrInfoShortName").text("n/a");
  //     $("#amrInfoGeneFamily").text("n/a");
  //     $("#amrInfoDrugClass").text("n/a");
  //     $("#amrInfoResMech").text("n/a");
  //   }
  //
  //   $("#amrInfoDescription").text(data.description);
  //   var cardUrl = "https://card.mcmaster.ca/aro/" + aroNum;
  //   $("#amrInfoUrl").html('<a href="' + cardUrl + '" target="_blank">'+ cardUrl +'</a>');
  //
  // }


// ---------------------------------------------------------------- genome spread coverage strip
var genomeSpreadShownTaxon = null;

function requestGenomeSpread(taxid, name) {
  genomeSpreadShownTaxon = { taxid: taxid, name: name };
  socket.emit('dashboard-genomeSpread-request', { clientId: uuid, taxid: taxid });
}

function hideGenomeSpreadPanel() {
  genomeSpreadShownTaxon = null;
  $('#genomeSpreadPanel').hide().empty();
  $('#selectedColumn tbody tr').removeClass('genomeSpreadSelected');
}

socket.on('dashboard-genomeSpread-response', function(data) {
  if (!genomeSpreadShownTaxon || Number(data.taxid) !== Number(genomeSpreadShownTaxon.taxid)) {
    return;
  }
  var message;
  if (!data.available) {
    message = 'Genome spread isn\'t available for this sample. It needs a BLAST classification with a genome reference table (see the MARTi documentation on genome spread).';
  } else if (!data.entry) {
    message = 'No coverage data for this taxon. Only taxa at species level or below with at least ' +
              data.minReads + ' reads placed on a reference genome are shown.';
  }
  // Leave out sections the sample can never have: genome coverage without a genome reference table
  // (and never for Kraken2 or Centrifuge), read statistics for runs from before they were added
  var sampleReadStats = dashboardSampleReadStats();
  var nodeReadStats = dashboardReadStatsByTaxid[genomeSpreadShownTaxon.taxid] || null;
  var readsHtml = sampleReadStats ? readStats.blockHtml(nodeReadStats, sampleReadStats) : '';
  if (!data.available && !readsHtml) {
    message = 'Neither genome coverage nor read statistics are available for this sample.';
  }
  $('#genomeSpreadPanel').html(genomeSpread.panelHtml(genomeSpreadShownTaxon.name, data.entry, message, readsHtml,
                                                      { showCoverage: !!data.available })).show();
});

// ---------------------------------------------------------------- read stats columns
// Mean read length, read quality, identity and query coverage. Hidden by default; the Columns menu
// shows them, and the choice is remembered in this browser.
var READ_STATS_COLUMNS = [7, 8, 9, 10];
var READ_STATS_STORAGE_KEY = 'martiTaxaTableReadStatsColumns';
var dashboardReadStatsByTaxid = {};

function dashboardSampleReadStats() {
  return (typeof dashboardSampleData !== 'undefined' && dashboardSampleData && dashboardSampleData.readStats) || null;
}

function readStatsColumn(field) {
  return {
    "title": readStats.LABELS[field],
    "render": function(data, type) {
      if (type === 'sort' || type === 'type') {
        return readStats.sortValue(data, field);
      }
      if (type === 'filter' || type === 'export') {
        var text = readStats.formatValue(field, data ? data[field] : null);
        return text === '-' ? '' : text.replace(/,/g, '');
      }
      return readStats.cellHtml(data, dashboardSampleReadStats(), field);
    }
  };
}

function loadReadStatsColumnChoice() {
  try {
    var saved = JSON.parse(window.localStorage.getItem(READ_STATS_STORAGE_KEY) || '[]');
    return Array.isArray(saved) ? saved : [];
  } catch (e) {
    return [];
  }
}

function saveReadStatsColumnChoice(fields) {
  try {
    window.localStorage.setItem(READ_STATS_STORAGE_KEY, JSON.stringify(fields));
  } catch (e) {
    // Storage unavailable: the choice just isn't remembered
  }
}

// A column is shown when it has been chosen and the sample has that value: Kraken2 and Centrifuge
// runs have read length and quality but no identity or coverage, and older runs have none. Values the
// sample doesn't have are greyed out in the menu, and the choice is kept for samples that do.
function applyReadStatsColumnVisibility(redraw) {
  var shown = loadReadStatsColumnChoice();
  var sampleStats = dashboardSampleReadStats();
  readStats.FIELDS.forEach(function(field, i) {
    var available = !!sampleStats && typeof sampleStats[field] === 'number';
    var visible = available && shown.indexOf(field) >= 0;
    taxonomyDataTable.column(READ_STATS_COLUMNS[i]).visible(visible, false);
    var $box = $('#taxaColumnsMenu input[data-field="' + field + '"]');
    $box.prop('checked', visible).prop('disabled', !available);
    $box.closest('label').toggleClass('taxaColumnNoData', !available)
        .attr('title', available ? '' : (sampleStats ? 'Not available for this classifier' : 'No read statistics for this sample'));
  });
  if (redraw) {
    taxonomyDataTable.columns.adjust().draw(false);
  }
}

function initialiseReadStatsColumns() {
  applyReadStatsColumnVisibility(true);

  $('#taxaColumnsMenu').on('click', function(e) {
    e.stopPropagation();
  });
  $('#taxaColumnsMenu').on('change', 'input[data-column="genomeSpread"]', function() {
    taxonomyDataTable.column(GENOME_SPREAD_COLUMN).visible(this.checked);
    saveGenomeSpreadColumnChoice(this.checked ? 'auto' : 'off');
  });
  $('#taxaColumnsMenu').on('change', 'input[data-field]', function() {
    var field = this.getAttribute('data-field');
    var i = readStats.FIELDS.indexOf(field);
    if (i < 0) { return; }
    taxonomyDataTable.column(READ_STATS_COLUMNS[i]).visible(this.checked);
    // Change only this field, so choices for values this sample doesn't have are kept
    var chosen = loadReadStatsColumnChoice().filter(function(f) { return f !== field; });
    if (this.checked) { chosen.push(field); }
    saveReadStatsColumnChoice(chosen);
  });
}

// ---------------------------------------------------------------- genome spread column
// Shown automatically when the sample has genome spread data and hidden when it hasn't. Unticking it in
// the Columns menu keeps it hidden (remembered in this browser) until it is ticked again.
var GENOME_SPREAD_COLUMN = 6;
var GENOME_SPREAD_STORAGE_KEY = 'martiTaxaTableGenomeSpreadColumn';
var genomeSpreadDataShown = null;  // whether the last tree had genome spread data (null before the first)

function treeHasGenomeSpread(node) {
  if (!node) { return false; }
  if (node.genomeSpread) { return true; }
  return (node.children || []).some(treeHasGenomeSpread);
}

function loadGenomeSpreadColumnChoice() {
  try {
    return window.localStorage.getItem(GENOME_SPREAD_STORAGE_KEY) === 'off' ? 'off' : 'auto';
  } catch (e) {
    return 'auto';
  }
}

function saveGenomeSpreadColumnChoice(choice) {
  try {
    window.localStorage.setItem(GENOME_SPREAD_STORAGE_KEY, choice);
  } catch (e) {
    // Storage unavailable: the choice just isn't remembered
  }
}

// Called on every tree update. The column is only switched when data appears or disappears (or for the
// first tree), so ticking it by hand isn't undone by the next update of a running sample.
function updateGenomeSpreadColumn(hasData) {
  var $box = $('#taxaColumnsMenu input[data-column="genomeSpread"]');
  $box.closest('label').attr('title', hasData ? '' : 'No genome spread data for this sample');
  $box.closest('label').toggleClass('taxaColumnNoData', !hasData);
  $box.prop('disabled', !hasData);
  if (hasData === genomeSpreadDataShown) { return; }
  genomeSpreadDataShown = hasData;
  var visible = hasData && loadGenomeSpreadColumnChoice() !== 'off';
  taxonomyDataTable.column(GENOME_SPREAD_COLUMN).visible(visible, false);
  $box.prop('checked', visible);
}
