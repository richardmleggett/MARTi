var plotLevelSelectedCompareText = "Read count";
var plotLevelSelectedCompareId = "read";
var plotLevelSelectedCompareTooltipPrefix;
var plotLevelSelectedCompareTreeName = "tree";

function refreshCompareSampleOrder() {
  updateCompareSampleSummary();
  if (typeof compareTreeDataGlobal === 'undefined' || !Array.isArray(compareTreeDataGlobal)) return;
  newCompareTreeData = true;
  updateComparePlots(compareTreeDataGlobal, true);
  newCompareTreeData = false;
  if (typeof rareData !== 'undefined' && rareData) plotRarefactionCompare(rareData);
  reorderAmrHm();
  renderCompareDistanceMatrix();
}

function refreshCompareSampleLabels() {
  refreshCompareSampleOrder();
  if (typeof renderCompareOrdination === 'function') renderCompareOrdination();
  if (typeof renderCompareDendrogram === 'function') renderCompareDendrogram();
  if (typeof renderCompareDiversityPlot === 'function') renderCompareDiversityPlot();
  if (typeof renderCompareUpSet === 'function') renderCompareUpSet();
}

var compareControlsByScope = new Map();

function initialiseComparePage() {
  var scope = compareSettingsScope();
  var controls = compareControlsByScope.get(scope) || {};
  compareControlsByScope.set(scope, controls);
  compareTreeDataGlobal = [];
  initialiseTaxonomicGroupSelector('#compareTaxonomicGroup', function() {
    if ($('#comparePlotsView').prop('hidden')) renderCompareUpSet();
    else updateComparePlots(compareTreeDataGlobal, true);
  });
  initialiseTaxonomyOptions('compareTaxonomyOptionsBar');
  socket.emit('abundance-options-request', { clientId: uuid, page: 'compare' });


  $('#taxonomicLevelSelectorCompare').text(taxonomicRankSelectedCompareText);
  taxonomicRankSelectedText = taxonomicRankSelectedCompareText;

    taxonomicRankSelectedTextLowerCase = taxonomicRankSelectedText.toLowerCase().replace(" ", "");

    $('#rarefactionCardTitleCompare').text("Taxa accumulation - " + taxonomicRankSelectedText);

  $('#taxonomicLevelSelectorCompareMenu a.rank:contains(' + taxonomicRankSelectedCompareText + ')').addClass("active");

  $('#minimumAbundanceButtonCompare').on( 'click', 'button', function () {
          if ( $(this).hasClass('active') ) {


          }
          else {
              $('#minimumAbundanceButtonCompare>button').removeClass('active');
              $(this).addClass('active');
              lcaAbundanceCompareUnformatted = this.textContent;
              lcaAbundanceCompare = lcaFormat(this.textContent.slice(0, -1));
              socket.emit('compare-tree-request',{
                clientId: uuid,
                lca: "lca_"+lcaAbundanceCompare
              });
              socket.emit('compare-accumulation-request',{
                clientId: uuid,
                rank:taxonomicRankSelectedTextLowerCase,
                lca: "lca_"+lcaAbundanceCompare
              });
          }

  });

  $('#minimumAbundanceButtonCompare>button').removeClass('active');

  $("#minimumAbundanceButtonCompare>button").filter(function() {
      return $(this).text() == lcaAbundanceCompareUnformatted;
  }).addClass("active");


  $('#taxonomicLevelSelectorCompareMenu').on( 'click', 'a.rank', function () {
          if ( $(this).hasClass('active') ) {
          }
          else {
              $('#taxonomicLevelSelectorCompareMenu a.rank').removeClass('active');
              $(this).addClass('active');
              taxonomicRankSelectedCompareText = this.textContent;
              taxonomicRankSelectedText = taxonomicRankSelectedCompareText;

                taxonomicRankSelectedTextLowerCase = taxonomicRankSelectedText.toLowerCase().replace(" ", "");

              $('#taxonomicLevelSelectorCompare').text(taxonomicRankSelectedText);
              $('#rarefactionCardTitleCompare').text("Taxa accumulation - " + taxonomicRankSelectedText);
              taxonomicRankSelectedCompare = taxonomicLevelDict[taxonomicRankSelectedCompareText];
              taxonomicRankChangedCompare = true;
              updateComparePlots(compareTreeDataGlobal,true);
              taxonomicRankChangedCompare = false;
              requestCompareOrdination();
              requestCompareDendrogram();
              requestCompareDistanceMatrix();
              renderCompareTaxonCorrelation();
              renderCompareCooccurrence();
              renderCompareUpSet();
              socket.emit('compare-accumulation-request',{
                clientId: uuid,
                rank:taxonomicRankSelectedTextLowerCase,
                lca: "lca_"+lcaAbundanceCompare
              });
          }
  });


  plotLevelSelectedCompareId = controls.units || "read";
  plotLevelSelectedCompareText = $('#plotLevelSelectorMenu a.rank').filter(function() {
    return $(this).data('id') === plotLevelSelectedCompareId;
  }).text() || 'Read count';
  plotLevelSelectorChanged = true;
  plotLevelSelectedCompareTooltipPrefix = plotLevelSelectorDashboardObject[plotLevelSelectedCompareId].prefix;
  plotLevelSelectedCompareTreeName = plotLevelSelectorDashboardObject[plotLevelSelectedCompareId].treeName;

  $('#plotLevelSelectorCompare').text(plotLevelSelectedCompareText);

  $('#plotLevelSelectorMenu a.rank:contains(' + plotLevelSelectedCompareText + ')').addClass("active");
  // replacePlotLevelText();

  $('#plotLevelSelectorMenu').on( 'click', 'a.rank', function () {
          if ( $(this).hasClass('active') ) {

          }
          else {
            $('#plotLevelSelectorMenu a.rank').removeClass('active');
            plotLevelSelectedCompareText = this.textContent;
            plotLevelSelectedCompareId = $(this).data('id');
            controls.units = plotLevelSelectedCompareId;
            $('#plotLevelSelectorCompare').text(plotLevelSelectedCompareText);
            $(this).addClass('active');
            plotLevelSelectedCompareTooltipPrefix = plotLevelSelectorDashboardObject[plotLevelSelectedCompareId].prefix;
            plotLevelSelectedCompareTreeName = plotLevelSelectorDashboardObject[plotLevelSelectedCompareId]["treeName"];
            plotLevelSelectorChanged = true;
            newCompareTreeData = true;
            updateComparePlots(compareTreeDataGlobal,true);
            plotLevelSelectorChanged = false;
            newCompareTreeData = false;
            if (compareAccumulationDataAvailable) plotRarefactionCompare(rareData);
          }
    });



  compareSampleOrderLoad();
  sampleOrdertype = controls.order || (manualSortCompareSamplePaths.length ? "Manual" : "ID asc");

  $('#sampleOrderCompareButton').text(sampleOrdertype);
  $('#sampleOrderCompareMenu a.rank:contains(' + sampleOrdertype + ')').addClass("active");


  $('#sampleOrderCompareMenu').on( 'click', 'a.rank', function () {
          if ( $(this).hasClass('active') ) {
          }
          else {
              $('#sampleOrderCompareMenu a.rank').removeClass('active');
              $(this).addClass('active');
              sampleOrdertype = this.textContent;
              controls.order = sampleOrdertype;
              $('#sampleOrderCompareButton').text(sampleOrdertype);
              refreshCompareSampleOrder();
          }
  });
  $('[data-compare-sample-sort]').on('click', function() {
    var column = this.dataset.compareSampleSort;
    var order = column + (sampleOrdertype === column + ' asc' ? ' desc' : ' asc');
    $('#sampleOrderCompareMenu a.rank').filter(function() {
      return this.textContent === order;
    }).trigger('click');
  });
  updateCompareSampleSummary();

  initialiseCompareStackedBar();
  initialiseCompareMultiDonut();

  initialiseHeatmapTaxa();
  initialiseCompareViews();
  initialiseCompareTaxonTrends();
  TaxonIdPicker.initialise({ searchId: 'compareHmTaxaTaxonSearch',
    listId: 'compareHmTaxaTaxonSuggestions', statusId: 'compareHmTaxaTaxonSearchStatus', idsId: 'compareHmTaxaIds' });
  TaxonIdPicker.initialise({ searchId: 'compareTaxonTrendsTaxonSearch',
    listId: 'compareTaxonTrendsTaxonSuggestions', statusId: 'compareTaxonTrendsTaxonSearchStatus',
    idsId: 'compareTaxonTrendsIds' });
  initialiseCompareOrdination();
  initialiseCompareDendrogram();
  initialiseCompareDistanceMatrix();
  initialiseCompareTaxonCorrelation();
  initialiseCompareCooccurrence();
  initialiseCompareUpSet();
  initialiseCompareDiversity();
  initialiseCompareTree();
  initialiseComparePlotPanels();



  compareAccumulationDataAvailable = false;
  compareAmrDataAvailable = false;

  socket.emit('compare-tree-request',{
    clientId: uuid,
    lca: "lca_"+lcaAbundanceCompare
  });



  socket.emit('compare-accumulation-request',{
    clientId: uuid,
    rank:taxonomicRankSelectedTextLowerCase,
    lca: "lca_"+lcaAbundanceCompare
  });

  $("#accumulationChartRow").hide();

  $("#compareAmrHmRow").hide();

  socket.emit('compare-amr-request',{
    clientId: uuid
  });

  sortableCompareNames = new Sortable(compareSampleNameList, {
      animation: 150,
      ghostClass: 'compareSampleGhostClass',
      handle: '.compareSampleDragHandle',
      onUpdate: function () {
        var visibleOrder = [];
        $('#compareSampleNameList tr').each(function() {
          visibleOrder.push([this.getAttribute('data-pathrun'), this.getAttribute('data-pathname')]);
        });
        compareSampleOrderSave(visibleOrder);

        $('#sampleOrderCompareMenu a.rank').removeClass('active');
        sampleOrdertype = "Manual";
        controls.order = sampleOrdertype;
        $('#sampleOrderCompareMenu a.rank:contains(' + sampleOrdertype + ')').addClass("active");
        $('#sampleOrderCompareButton').text(sampleOrdertype);
        refreshCompareSampleOrder();
      }

  });



d3.select('#exportCompareDonutSVG').on('click', function(){
  compareTaxaDonutExport();
  var date = getDate() + "_" + getTime();
  var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_")
  var outputFilename = "compare_taxa_donuts_lca_" + lcaAbundanceCompare + "_" + levelSelected + "_" + date;
  save_as_svg_with_style('mergedCompareDonutPlot','/css/compareDonut.css',outputFilename,false,'merged-div');
});

d3.select('#exportCompareDonutPNG').on('click', function(){
  compareTaxaDonutExport();
  var date = getDate() + "_" + getTime();
  var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_")
  var outputFilename = "compare_taxa_donuts_lca_" + lcaAbundanceCompare + "_" + levelSelected + "_" + date;
  save_as_raster_with_style('mergedCompareDonutPlot','/css/compareDonut.css',outputFilename,2,'png',false,'merged-div');
});

d3.select('#exportCompareDonutJPG').on('click', function(){
  compareTaxaDonutExport();
  var date = getDate() + "_" + getTime();
  var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_")
  var outputFilename = "compare_taxa_donuts_lca_" + lcaAbundanceCompare + "_" + levelSelected + "_" + date;
  save_as_raster_with_style('mergedCompareDonutPlot','/css/compareDonut.css',outputFilename,2,'jpg',false,'merged-div');
});


  function compareStackedBarExportType() {
    if (compareStackedBarStyle !== "area") return "stacked_bar";
    return compareStackedBarYAxis === "read" ? "streamgraph" : "stacked_area";
  }

  d3.select('#exportTaxaStackedBarSVG').on('click', function(){
    compareTaxaStackedBarExport();
    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_")
    var outputFilename = "compare_taxa_" + compareStackedBarExportType() +
      "_lca_" + lcaAbundanceCompare + "_" + levelSelected + "_" + date;
    save_as_svg_with_style('mergedStackedBarPlot','/css/stackedBar.css',outputFilename,false,'merged-div');
  });

  d3.select('#exportTaxaStackedBarPNG').on('click', function(){
    compareTaxaStackedBarExport();
    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_")
    var outputFilename = "compare_taxa_" + compareStackedBarExportType() +
      "_lca_" + lcaAbundanceCompare + "_" + levelSelected + "_" + date;
    save_as_raster_with_style('mergedStackedBarPlot','/css/stackedBar.css',outputFilename,2,'png',false,'merged-div');
  });

  d3.select('#exportTaxaStackedBarJPG').on('click', function(){
    compareTaxaStackedBarExport();
    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_")
    var outputFilename = "compare_taxa_" + compareStackedBarExportType() +
      "_lca_" + lcaAbundanceCompare + "_" + levelSelected + "_" + date;
    save_as_raster_with_style('mergedStackedBarPlot','/css/stackedBar.css',outputFilename,2,'jpg',false,'merged-div');
  });




  d3.select('#exportAccumulationSVG').on('click', function(){
    dashboardAccumulationExport();
    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_")
    var outputFilename = "compare_" + levelSelected + "_accumulation_" + lcaAbundanceCompare + "_" + date;
    save_as_svg_with_style('mergedAccumulationPlot','/css/rarefactionCompare.css',outputFilename,false,'merged-div');
  });

  d3.select('#exportAccumulationPNG').on('click', function(){
    dashboardAccumulationExport();
    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_")
    var outputFilename = "compare_" + levelSelected + "_accumulation_" + lcaAbundanceCompare + "_" + date;
    save_as_raster_with_style('mergedAccumulationPlot','/css/rarefactionCompare.css',outputFilename,2,'png',false,'merged-div');
  });

  d3.select('#exportAccumulationJPG').on('click', function(){
    dashboardAccumulationExport();
    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_")
    var outputFilename = "compare_" + levelSelected + "_accumulation_" + lcaAbundanceCompare + "_" + date;
    save_as_raster_with_style('mergedAccumulationPlot','/css/rarefactionCompare.css',outputFilename,2,'jpg',false,'merged-div');
  });


  d3.select('#exportCompareHmTaxaSVG').on('click', function(){

    var date = getDate() + "_" + getTime();
    var levelSelected = heatmapTaxaExportLabel();
    var outputFilename = "compare_taxa_heatmap_lca_" + lcaAbundanceCompare + "_" + levelSelected + "_" + date;
    var exportSVG = $("#compareHmTaxa");
    var exportSVGWidth = exportSVG.width();
    $(exportSVG).attr('width',exportSVGWidth);

    save_as_svg_with_style('compareHmTaxa','/css/heatmapTaxa.css',outputFilename,true);

  });

  d3.select('#exportCompareHmTaxaPNG').on('click', function(){

    var date = getDate() + "_" + getTime();
    var levelSelected = heatmapTaxaExportLabel();
    var outputFilename = "compare_taxa_heatmap_lca_" + lcaAbundanceCompare + "_" + levelSelected + "_" + date;
    var exportSVG = $("#compareHmTaxa");
    var exportSVGWidth = exportSVG.width();
    $(exportSVG).attr('width',exportSVGWidth);

    save_as_raster_with_style('compareHmTaxa','/css/heatmapTaxa.css',outputFilename,2,'png',true);
  });

  d3.select('#exportCompareHmTaxaJPG').on('click', function(){

    var date = getDate() + "_" + getTime();
    var levelSelected = heatmapTaxaExportLabel();
    var outputFilename = "compare_taxa_heatmap_lca_" + lcaAbundanceCompare + "_" + levelSelected + "_" + date;
    var exportSVG = $("#compareHmTaxa");
    var exportSVGWidth = exportSVG.width();
    $(exportSVG).attr('width',exportSVGWidth);

    save_as_raster_with_style('compareHmTaxa','/css/heatmapTaxa.css',outputFilename,2,'jpg',true);
  });



  d3.select('#exportCompareTreeSVG').on('click', function(){

    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_");
    var outputFilename = "compare_taxa_tree_lca_" + levelSelected + "_tree_lca_" + lcaAbundanceCompare + "_" + date;
    var exportSVG = $("#compareTreeSvg")[0];
    var exportSVGWidth = exportSVG.getBBox().width + 200;
    $(exportSVG).attr('width',exportSVGWidth);

    save_as_svg_with_style('compareTreeSvg','/css/compareTree.css',outputFilename,true);
  });

  d3.select('#exportCompareTreePNG').on('click', function(){

    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_");
    var outputFilename = "compare_taxa_tree_lca_" + levelSelected + "_tree_lca_" + lcaAbundanceCompare + "_" + date;
    var exportSVG = $("#compareTreeSvg")[0];
    var exportSVGWidth = exportSVG.getBBox().width + 200;
    $(exportSVG).attr('width',exportSVGWidth);

    save_as_raster_with_style('compareTreeSvg','/css/compareTree.css',outputFilename,2,'png',true);
  });

  d3.select('#exportCompareTreeJPG').on('click', function(){

    var date = getDate() + "_" + getTime();
    var levelSelected = taxonomicRankSelectedText.toLowerCase().replace(" ", "_");
    var outputFilename = "compare_taxa_tree_lca_" + levelSelected + "_tree_lca_" + lcaAbundanceCompare + "_" + date;
    var exportSVG = $("#compareTreeSvg")[0];
    var exportSVGWidth = exportSVG.getBBox().width + 200;
    $(exportSVG).attr('width',exportSVGWidth);

    save_as_raster_with_style('compareTreeSvg','/css/compareTree.css',outputFilename,2,'jpg',true);
  });


  $('#compareStackedBarUnclassified').on('change', function() {
  compareStackedBarUnclassified = this.checked ? 'show' : 'hide';
  updateComparePlots(compareTreeDataGlobal);
});

$('#compareDonutUnclassified').on('change', function() {
compareDonutUnclassified = this.checked ? 'show' : 'hide';
updateComparePlots(compareTreeDataGlobal);
});

$('#compareHmTaxaUnclassified').on('change', function() {
compareHmTaxaUnclassified = this.checked ? 'show' : 'hide';
updateComparePlots(compareTreeDataGlobal);
});

  compareStackedBarUnclassified = "show",
  compareDonutUnclassified = "show",
  compareHmTaxaUnclassified = "show";

$('#compareDonutHigherTaxaNode').on('change', function() {
  compareDonutHigherTaxaNode = this.checked ? 'show' : 'hide';
  updateComparePlots(compareTreeDataGlobal);
});

$('#compareHmTaxaHigherTaxaNode').on('change', function() {
  compareHmTaxaHigherTaxaNode = this.checked ? 'show' : 'hide';
  updateComparePlots(compareTreeDataGlobal);
});

$('#compareStackedBarHigherTaxaNode').on('change', function() {
  compareStackedBarHigherTaxaNode = this.checked ? 'show' : 'hide';
  updateComparePlots(compareTreeDataGlobal);
});

  
compareHmTaxaHigherTaxaNode = "show";  
compareDonutHigherTaxaNode = "show";
compareStackedBarHigherTaxaNode = "show";


  $(document).ready(function () {
      updateCompareSampleNameList(selectedCompareMetaDataArray);
  });

$('#compareTaxaTreeCard > .card-header').on('click', function(event) {
  if ($(event.target).closest('.comparePlotHeaderActions').length) return;

  var ctIsExpanded = $('#compareTaxaTreeCard div.card-header').attr("aria-expanded");
  if (ctIsExpanded == "false") {
  ctCard = true;
  taxonomicRankChangedCompare = true;

    setTimeout(function () {
      buildCompareTree(compareTreeDataGlobal);
      plotCompareTree(newCompareTree);
      taxonomicRankChangedCompare = false;
      $("#generatingTreeNotice").hide();

}, 50);


  } else {
  ctCard = false;


  }

  $('#collapseTree').collapse('toggle');

  });

$('#compareTaxaTreeCard > .card-header').on('keydown', function(event) {
  if (event.target !== this || (event.key !== 'Enter' && event.key !== ' ')) return;
  event.preventDefault();
  $(this).trigger('click');
});


ctCard = false;



};

function initialiseComparePlotPanels() {
  var panels = ['compareStackedBar', 'compareTree', 'compareDonut', 'compareAmrHm'];

  panels.forEach(function(prefix) {
    var panel = $('#' + prefix + 'Settings');
    var button = $('#' + prefix + 'SettingsButton');

    function setOpen(open, returnFocus) {
      panel.prop('hidden', !open);
      button.attr('aria-expanded', String(open)).toggleClass('active', open);
      if (open) {
        $('#' + prefix + 'SettingsTitle').trigger('focus');
      } else if (returnFocus) {
        button.trigger('focus');
      }
      if (prefix === 'compareStackedBar' && Array.isArray(stackedBarCompareData) &&
          stackedBarCompareData.length && taxaTotalCounts &&
          taxaTotalCounts.stackedBar && taxaTotalCounts.stackedBar.length) {
        window.requestAnimationFrame(function() {
          plotStackedBar(stackedBarCompareData, taxaTotalCounts.stackedBar);
        });
      }
      if (prefix === 'compareAmrHm' && typeof orderedAmrHmData !== 'undefined' && orderedAmrHmData) {
        window.requestAnimationFrame(function() {
          plotAmrHm(orderedAmrHmData, compareAmrHmGenes);
        });
      }
    }

    $('#' + prefix + 'SettingsForm').on('submit.comparePlotPanels', function(event) {
      event.preventDefault();
    });
    button.on('click.comparePlotPanels', function() {
      setOpen(panel.prop('hidden'), false);
    });
    $('#' + prefix + 'SettingsClose').on('click.comparePlotPanels', function() {
      setOpen(false, true);
    });
    panel.on('keydown.comparePlotPanels', function(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false, true);
      }
    });
  });

  $('#stackedBarCard, #compareTaxaTreeCard, #compareDonutCard, #compareAmrHmCard')
    .find('.dropdown-menu a[href="#"]').on('click.comparePlotPanels', function(event) {
      event.preventDefault();
    });

  // The tree header is also its collapse control; keep its actions independent.
  $('#compareTreeSettingsButton, #compareTreeExportButton').prop('disabled', true);
  $('#collapseTree').on('shown.bs.collapse.comparePlotPanels', function() {
    $('#compareTaxaTreeCard > .card-header').attr('aria-expanded', 'true').removeClass('collapsed');
    $('#compareTreeSettingsButton, #compareTreeExportButton').prop('disabled', false);
  }).on('hidden.bs.collapse.comparePlotPanels', function() {
    $('#compareTaxaTreeCard > .card-header').attr('aria-expanded', 'false').addClass('collapsed');
    $('#compareTreeSettings').prop('hidden', true);
    $('#compareTreeSettingsButton').attr('aria-expanded', 'false').removeClass('active');
    $('#compareTreeSettingsButton, #compareTreeExportButton').prop('disabled', true);
  });
}

var compareStackedBarUnclassified,
compareDonutUnclassified,
compareHmTaxaUnclassified,
compareDonutHigherTaxaNode,
compareHmTaxaHigherTaxaNode,
compareStackedBarHigherTaxaNode;

var taxonomicRankChangedCompare = false;

var sortableCompareNames;

var sampleOrdertype;

var stackedBarCompareData,
sortCompareNameArray;

var hmTaxaData;

var compareTaxaData;

var lcaAbundanceCompareUnformatted = "0.1%";
var lcaAbundanceCompare = "0.1";
var taxonomicRankSelectedCompare = 7;
var taxonomicRankSelectedCompareText = "Genus";


var compareAccumulationDataAvailable = false;
var compareAmrDataAvailable = false;

var opacityTransitionTime = 150;





    function topTaxaCompare(sample,run,inputSampleTree,chart,thresholdSelected,unclassified,unclassifiedNode,higherTaxaShow) {

    let thisSampleTree = [...inputSampleTree];

    var unclassifiedIndex = findWithAttr(thisSampleTree, "name", "unclassified");
    if (unclassified == "hide" && unclassifiedIndex != -1) {
        thisSampleTree.splice(unclassifiedIndex,1);
    } else if (unclassified == "show" && unclassifiedIndex == -1){
        if (unclassifiedNode !== undefined) {
        thisSampleTree.push(unclassifiedNode);
        }
    };

    const sumOfChartValues = thisSampleTree.reduce((sum, node) => sum + node.chartValue, 0);
    if (higherTaxaShow == "show") {  
      var rootTotal = compareTaxaData["-5"]["values"][run][sample]["rootSum"];
      var higherTaxaNodeValue = rootTotal - sumOfChartValues;
      if (unclassified == "hide" && unclassifiedNode) {
        higherTaxaNodeValue -= unclassifiedNode.chartValue;
      }

      if (higherTaxaNodeValue > 0) {
        assignToObject(compareTaxaData, ["-5", 'values', run, sample, 'chartValue'], higherTaxaNodeValue);
        var higherTaxaNode = {name: "Higher taxa", ncbiRank: "n/a", ncbiID: -5, chartValue: higherTaxaNodeValue};
        thisSampleTree.push(higherTaxaNode);
      }
    }


      var sorted = thisSampleTree.sort(function(a, b) {
          return b.chartValue - a.chartValue
      })

      var topTaxaArray = [];

      for (const [i,taxa] of sorted.entries()) {
        var thresholdVal;

        if(i < thresholdSelected) {
          thresholdVal = taxa.ncbiID;
        } else {
          thresholdVal = "Other";
        };


        topTaxaArray.push({
            name: compareTaxaData[taxa.ncbiID]["name"],
            value: taxa.chartValue,
            ncbiRank: compareTaxaData[taxa.ncbiID]["ncbiRank"],
            ncbiID: taxa.ncbiID,
            threshold: thresholdVal
        });

      };



        var topTaxaCompareArray = d3.nest()
            .key(function(d) {
                return d.threshold;
            })
            .rollup(function(v) {
              return {
                thresholdName: thresholdName(v),
                ncbiRank: rank(v),
                ncbiID: ncbiID(v),
                value: d3.sum(v, function(d) {
                  return d.value;
              })
            }
            })
            .entries(topTaxaArray)
            .map(function(g) {
                return {
                    label: g.values.thresholdName,
                    value: g.values.value,
                    ncbiRank: g.values.ncbiRank,
                    ncbiID: g.values.ncbiID
                }
            })
            .sort(function(a, b) {
                return b.value - a.value
            });


        var sampleReadCount = d3.sum(topTaxaCompareArray, function(d) {
            return d.value;
        });

        var sampleDataArray = {sample:sample,totalReadCount:sampleReadCount,runId:run};

        topTaxaCompareArray.forEach(function(d) {
          var proportion = d.value/sampleReadCount;
            sampleDataArray[d.label] = {value:d.value,ncbiRank:d.ncbiRank,ncbiID:d.ncbiID,proportion:proportion};
            sampleDataArray[d.ncbiID] = {name:d.label,value:d.value,ncbiRank:d.ncbiRank,ncbiID:d.ncbiID,proportion:proportion};


            // var findTaxa = taxaTotalCounts[chart].findIndex(taxa => taxa.name == d.label);
            var findTaxa = taxaTotalCounts[chart].findIndex(taxa => taxa.ncbiID == d.ncbiID);

            if (findTaxa != -1) {
              taxaTotalCounts[chart][findTaxa].totalValue += d.value;
              taxaTotalCounts[chart][findTaxa].proportionSum += proportion;
            } else {
              taxaTotalCounts[chart].push({name: d.label,ncbiID:d.ncbiID,totalValue: d.value,proportionSum: proportion});
            };


        });

        formattedData[chart].push(sampleDataArray);
};


var compareDonutTopN = 10;
var compareStackedBarTopN = 10;
var compareAmrHmTopN = 10;
var formattedData = {};


var taxaTotalCounts = {"donut":[],"stackedBar":[]};

var donutCompareData = [];

function applyCompareSampleOrder() {
sortCompareNameArray = [];

if (sampleOrdertype == "Manual" && manualSortCompareSamplePaths.length !== 0) {
  var manuallyOrderedSamples = compareSampleOrderSort(selectedCompareMetaDataArray);
  selectedCompareMetaDataArray.splice(0, selectedCompareMetaDataArray.length, ...manuallyOrderedSamples);
  sortCompareNameArray = selectedCompareMetaDataArray.map(function(sample) {
    return { name: sample.id, runId: sample.runId, pathRun: sample.pathRun, pathName: sample.pathName };
  });
} else if (sampleOrdertype == "ID asc"){
selectedCompareMetaDataArray.sort(function(x, y){
 return d3.ascending(compareSampleDisplayName(x.pathRun, x.pathName, x.id),
   compareSampleDisplayName(y.pathRun, y.pathName, y.id));
})
  for (const sample of selectedCompareMetaDataArray) {
    sortCompareNameArray.push({
      name: sample.id,
      runId: sample.runId
    });
  };
} else if (sampleOrdertype == "ID desc"){


selectedCompareMetaDataArray.sort(function(x, y){
 return d3.descending(compareSampleDisplayName(x.pathRun, x.pathName, x.id),
   compareSampleDisplayName(y.pathRun, y.pathName, y.id));
})
  for (const sample of selectedCompareMetaDataArray) {
    sortCompareNameArray.push({
      name: sample.id,
      runId: sample.runId
    });
  };

} else if (sampleOrdertype == "Run asc"){
selectedCompareMetaDataArray.sort(function(x, y){
  var result = d3.ascending(x.displayRunId || x.runId, y.displayRunId || y.runId);
  if (result === 0) {
    result = d3.ascending(x.id, y.id);
  }
return result;
 // return d3.ascending(x.runId, y.runId);
})
  for (const sample of selectedCompareMetaDataArray) {
    sortCompareNameArray.push({
      name: sample.id,
      runId: sample.runId
    });
  };
} else if (sampleOrdertype == "Run desc"){
selectedCompareMetaDataArray.sort(function(x, y){
  var result = d3.descending(x.displayRunId || x.runId, y.displayRunId || y.runId);
  if (result === 0) {
    result = d3.descending(x.id, y.id);
  }
return result;
 // return d3.descending(x.runId, y.runId);
})
  for (const sample of selectedCompareMetaDataArray) {
    sortCompareNameArray.push({
      name: sample.id,
      runId: sample.runId
    });
  };

} else if (sampleOrdertype == "Group asc" || sampleOrdertype == "Group desc") {
  var groupDescending = sampleOrdertype == "Group desc";
  selectedCompareMetaDataArray.sort(function(a, b) {
    return compareSampleGroupCompare(a, b, groupDescending);
  });
  sortCompareNameArray = selectedCompareMetaDataArray.map(function(sample) {
    return { name: sample.id, runId: sample.runId, pathRun: sample.pathRun, pathName: sample.pathName };
  });

} else if (sampleOrdertype == "Barcode asc" || sampleOrdertype == "Barcode desc") {
  var barcodeDescending = sampleOrdertype == "Barcode desc";
  selectedCompareMetaDataArray.sort(function(a, b) {
    return compareSampleBarcodeCompare(a, b, barcodeDescending);
  });
  sortCompareNameArray = selectedCompareMetaDataArray.map(function(sample) {
    return { name: sample.id, runId: sample.runId, pathRun: sample.pathRun, pathName: sample.pathName };
  });

} else if (sampleOrdertype === "Project asc" || sampleOrdertype === "Project desc") {
  var projectDirection = sampleOrdertype === "Project asc" ? 1 : -1;
  selectedCompareMetaDataArray.sort(function(a, b) {
    if (!a.project || !b.project) return Number(!a.project) - Number(!b.project);
    return martiTableCollator.compare(a.projectName || a.project, b.projectName || b.project) * projectDirection;
  });
  sortCompareNameArray = selectedCompareMetaDataArray.map(function(sample) {
    return { name: sample.id, runId: sample.runId, pathRun: sample.pathRun, pathName: sample.pathName };
  });
}

// else if (sampleOrdertype == "Sequencing date asc"){
//   selectedCompareMetaDataArray.sort(function(x, y){
//    return d3.ascending(x.sequencingDate, y.sequencingDate);
// })
//     for (const sample of selectedCompareMetaDataArray) {
//       sortCompareNameArray.push({
//         name: sample.id,
//         runId: sample.runId
//       });
//     };
// } else if (sampleOrdertype == "Sequencing date desc"){
//   selectedCompareMetaDataArray.sort(function(x, y){
//    return d3.descending(x.sequencingDate, y.sequencingDate);
// })
//     for (const sample of selectedCompareMetaDataArray) {
//       sortCompareNameArray.push({
//         name: sample.id,
//         runId: sample.runId
//       });
//     };
// }
else if (sampleOrdertype == "Yield asc"){
  selectedCompareMetaDataArray.sort(function(x, y){
   return d3.ascending(x.yieldBases, y.yieldBases);
})
    for (const sample of selectedCompareMetaDataArray) {
      sortCompareNameArray.push({
        name: sample.id,
        runId: sample.runId
      });
    };
} else if (sampleOrdertype == "Yield desc"){
  selectedCompareMetaDataArray.sort(function(x, y){
   return d3.descending(x.yieldBases, y.yieldBases);
})
    for (const sample of selectedCompareMetaDataArray) {
      sortCompareNameArray.push({
        name: sample.id,
        runId: sample.runId
      });
    };
} else if (sampleOrdertype == "Reads analysed asc"){
  selectedCompareMetaDataArray.sort(function(x, y){
   return d3.ascending(x.readsAnalysed, y.readsAnalysed);
})
    for (const sample of selectedCompareMetaDataArray) {
      sortCompareNameArray.push({
        name: sample.id,
        runId: sample.runId
      });
    };
} else if (sampleOrdertype == "Reads analysed desc"){
  selectedCompareMetaDataArray.sort(function(x, y){
   return d3.descending(x.readsAnalysed, y.readsAnalysed);
})
    for (const sample of selectedCompareMetaDataArray) {
      sortCompareNameArray.push({
        name: sample.id,
        runId: sample.runId
      });
    };
} else {
  selectedCompareMetaDataArray.sort(function(x, y){
   return d3.ascending(compareSampleDisplayName(x.pathRun, x.pathName, x.id),
     compareSampleDisplayName(y.pathRun, y.pathName, y.id));
  })
    for (const sample of selectedCompareMetaDataArray) {
      sortCompareNameArray.push({
        name: sample.id,
        runId: sample.runId
      });
    };
}


d3.select("#compareSampleNameList").selectAll("tr").sort(function(a, b){
  function position(sample) {
    return sortCompareNameArray.findIndex(function(entry) {
      return entry.pathRun === undefined
        ? entry.name == sample.id && entry.runId == sample.runId
        : entry.pathRun == sample.pathRun && entry.pathName == sample.pathName;
    });
  }
  return position(a) - position(b);
})
updateCompareSampleSummary();
}

function updateComparePlots(compareSampleData,treeplot) {
  applyCompareSampleOrder();
  var group = selectedTaxonomicGroup;
  var hasGroupResults = false;
  $('#comparePlotsView').removeClass('taxonomicGroupEmpty');
  $('#compareTaxonomicGroupEmpty').prop('hidden', true);

compareTaxaData = {"n/a":{name: "Other", ncbiRank: "n/a"},"-5":{name: "Higher taxa", ncbiRank: "n/a", values: {}}};

    if(isEmpty(compareSampleData)) {
      renderCompareTaxonTrends([]);
    } else {

      formattedData = {"donut":[],"stackedBar":[],"hmTaxa":[]};
      taxaTotalCounts = {"donut":[],"stackedBar":[],"hmTaxa":[]};


for (var sample of compareSampleData) {

  var id;
  var runId;

for (var sampleData of selectedCompareMetaDataArray) {
  if (sample.id == sampleData.pathName && sample.runId == sampleData.pathRun) {
    id = sampleData.id;
    runId = sampleData.runId;
  }
};

  var unclassifiedNode;

  sample.jsonId = id;
  sample.jsonRunId = runId;

  var data = sample["tree"][plotLevelSelectedCompareTreeName];

  if (plotLevelSelectorChanged) {
    plotLevelDataManipulation(plotLevelSelectedCompareId,data);
  }
  if (group) {
    data = TaxonomicGroups.filterTree(data, group);
    hasGroupResults ||= Number(data.summedValue) > 0;
  }

  assignToObject(compareTaxaData, ["-5", 'values', runId, id, 'rootSum'], data.summedValue);

  var sampleLeaves = [];
  var sampleTaxaAtRank = [];

  function taxaAtRank(d) {

    if (d.rank < taxonomicRankSelectedCompare) {
      if (taxonomicRankSelectedCompare == 10 && (!group || d.ncbiID != 1)) {
        sampleTaxaAtRank.push(d);
      };
      if (d.name == "unclassified") {
        unclassifiedNode = d;
        unclassifiedNode.chartValue = unclassifiedNode.value;
      };
      if (d.children) {
        d.children.forEach(function(c){
            taxaAtRank(c);
          });
      } else {
        sampleLeaves.push(d.ncbiID);
      };
    } else if (d.rank == taxonomicRankSelectedCompare) {
      sampleLeaves.push(d.ncbiID);
      sampleTaxaAtRank.push(d);
    };



  };
  taxaAtRank(data);


    thisSampleTree = sampleTaxaAtRank;

    thisSampleTree.forEach(function(d) {
      if (sampleLeaves.includes(d.ncbiID)){
        d.chartValue = d.summedValue;
      } else {
        d.chartValue = d.value;
      };
    });

    var thisSampleTreeSorted = thisSampleTree.sort(function(a, b) {
        return b.chartValue - a.chartValue
    })

    var unclassifiedIndex = findWithAttr(thisSampleTreeSorted, "name", "unclassified");
    if (unclassifiedIndex == -1 && unclassifiedNode) {
        thisSampleTreeSorted.push(unclassifiedNode);
    }


      for (const [i,taxa] of thisSampleTreeSorted.entries()) {

        if (!compareTaxaData.hasOwnProperty(taxa.ncbiID)){
          compareTaxaData[taxa.ncbiID] = {
            name: taxa.name,
            values: {},
            ncbiRank: taxa.ncbiRank
          };
        };

        assignToObject(compareTaxaData, [taxa.ncbiID, 'values', runId, id, 'count'], taxa.value);
        assignToObject(compareTaxaData, [taxa.ncbiID, 'values', runId, id, 'summedCount'], taxa.summedValue);
        assignToObject(compareTaxaData, [taxa.ncbiID, 'values', runId, id, 'chartValue'], taxa.chartValue);

      };




  topTaxaCompare(id,runId,thisSampleTreeSorted,"donut",compareDonutTopN,compareDonutUnclassified,unclassifiedNode,compareDonutHigherTaxaNode);

  topTaxaCompare(id,runId,thisSampleTreeSorted,"stackedBar",compareStackedBarTopN,compareStackedBarUnclassified,unclassifiedNode,compareStackedBarHigherTaxaNode);

  topTaxaCompare(id,runId,thisSampleTreeSorted,"hmTaxa",compareHmTaxaTopN,compareHmTaxaUnclassified,unclassifiedNode,compareHmTaxaHigherTaxaNode);


  };

updateCompareDiversityTable(compareSampleData);
if (group && !hasGroupResults) {
  $('#comparePlotsView').addClass('taxonomicGroupEmpty');
  $('#compareTaxonomicGroupEmpty').text('No ' + group + ' results at this LCA cutoff.').prop('hidden', false);
  return;
}

donutCompareData = [];
stackedBarCompareData = [];
hmTaxaData = [];

for (const sample of sortCompareNameArray){

  for (const sampleData of formattedData.donut) {
    if (sampleData.sample == sample.name && sampleData.runId == sample.runId) {
      donutCompareData.push(sampleData);
    }
  }

  for (const sampleData of formattedData.stackedBar) {
    if (sampleData.sample == sample.name && sampleData.runId == sample.runId) {
      stackedBarCompareData.push(sampleData);
    }
  }

for (const sampleData of formattedData.hmTaxa) {
  if (sampleData.sample == sample.name && sampleData.runId == sample.runId) {
    hmTaxaData.push(sampleData);
  }
}
}




taxaTotalCounts["donut"].sort(function(a, b) {
    return b.proportionSum - a.proportionSum;
});

taxaTotalCounts["stackedBar"].sort(function(a, b) {
    return b.proportionSum - a.proportionSum;
});

taxaTotalCounts["hmTaxa"].sort(function(a, b) {
    return b.proportionSum - a.proportionSum;
});



donutCompareTaxa = [];

for (var taxa of taxaTotalCounts["donut"]) {
  donutCompareTaxa.push(taxa.name);
}

var limitedHeatmapTaxa = HeatmapTaxaSelection.limitTopTaxaRows(
  taxaTotalCounts["hmTaxa"], compareHmTaxaMaxRows
);
hmTaxaTaxa = limitedHeatmapTaxa.ids;
hmTaxaCandidateCount = limitedHeatmapTaxa.total;


plotStackedBar(stackedBarCompareData,taxaTotalCounts["stackedBar"]);

plotCompareDonut(donutCompareData,taxaTotalCounts["donut"]);

renderCompareHeatmapTaxa(compareSampleData);
renderCompareTaxonTrends(compareSampleData);



if (treeplot){


    if (sortCompareNameArray.length <= 6){
      ctCard = true;

      var ctIsExpanded = $('#compareTaxaTreeCard div.card-header').attr("aria-expanded");
      if (ctIsExpanded == "false") {
        $('#compareTaxaTreeCard div.card-header:not(dropdown)').trigger('click');
      }

    }
    if (ctCard) {
      buildCompareTree(compareSampleData)
      plotCompareTree(newCompareTree);
    };

}

      };

};


function makeAssignmentExportData(compareSampleData) {
  try {
    var result = buildSampleAssignmentExport(
      exportCardObject.selectedSamples, compareSampleData, exportCardObject);
    if (result.missingSamples.length) {
      var missing = result.missingSamples.map(function(sample) {
        return sample.sampleId + ' (' + sample.runId + '/' + sample.directory + ')';
      });
      $('#sampleExportStatus').addClass('text-danger')
        .text('No tree at ' + exportCardObject.lca + '% for: ' + missing.join(', ') + '. Export cancelled.');
      return;
    }
    if (!result.rowCount) {
      $('#sampleExportStatus').addClass('text-danger')
        .text('No taxa matched these export settings.');
      return;
    }

    var date = getDate() + '_' + getTime();
    var levelSelected = exportCardObject.rankName.toLowerCase().replace(/\s+/g, '_');
    var outputFilename = 'marti_assignments_lca_' + exportCardObject.lca + '_' + levelSelected + '_' + date;
    var contentType = exportCardObject.extension === 'csv' ? 'text/csv;charset=utf-8;'
      : 'text/plain;charset=utf-8;';
    saveAs(new Blob([result.text], { type: contentType }),
      outputFilename + '.' + exportCardObject.extension);
    $('#sampleExportStatus').removeClass('text-danger')
      .text('Exported ' + result.rowCount + ' taxon rows.');
  } catch (error) {
    console.error('Assignment export failed:', error);
    $('#sampleExportStatus').addClass('text-danger')
      .text('The export could not be prepared. Check the browser console for details.');
  } finally {
    exportRequestPending = false;
    $('#sampleExportButton').prop('disabled', false);
  }
}

function updateCompareSampleNameList(names) {
  if (sampleOrdertype === 'Manual' && manualSortCompareSamplePaths.length) {
    names = compareSampleOrderSort(names);
  }
  var compareSampleList = d3.select('#compareSampleNameList').selectAll('tr')
    .data(names, function(d) { return JSON.stringify([String(d.pathRun), String(d.pathName)]); });

  var newRows = compareSampleList.enter().append('tr');
  newRows.append('td').append('span')
    .attr('class', 'compareSampleDragHandle')
    .attr('role', 'img')
    .attr('aria-label', 'Drag to reorder sample')
    .attr('title', 'Drag to reorder sample')
    .html('<i class="fas fa-grip-vertical" aria-hidden="true"></i>');
  var nameCells = newRows.append('td').append('div').attr('class', 'compareSampleNameCell');
  nameCells.append('input')
    .attr('type', 'text')
    .attr('class', 'form-control form-control-sm compareSampleAliasInput')
    .attr('autocomplete', 'off');
  nameCells.append('button')
    .attr('type', 'button')
    .attr('class', 'btn btn-link btn-sm compareSampleNameButton')
    .attr('title', 'Open Dashboard')
    .attr('aria-label', 'Open sample Dashboard')
    .html('<i class="fas fa-external-link-alt" aria-hidden="true"></i>');
  newRows.append('td').append('span').attr('class', 'compareSampleRun');
  newRows.append('td').attr('class', 'compareSampleBarcode');
  var groupCells = newRows.append('td').append('div').attr('class', 'compareSampleGroupCell');
  groupCells.append('input')
    .attr('type', 'text')
    .attr('class', 'form-control form-control-sm compareSampleGroupInput')
    .attr('list', 'compareGroupSuggestions')
    .attr('placeholder', 'Ungrouped');
  groupCells.append('button')
    .attr('type', 'button')
    .attr('class', 'btn btn-link btn-sm compareSampleGroupReset')
    .attr('title', 'Reset to project default')
    .attr('hidden', 'hidden')
    .html('<i class="fas fa-undo" aria-hidden="true"></i>');

  newRows.append('td').attr('class', 'compareSampleProject');
  compareSampleList.exit().remove();
  compareSampleList = d3.select('#compareSampleNameList').selectAll('tr');
  compareSampleList
    .attr('data-id', function(d) { return d.id; })
    .attr('data-run', function(d) { return d.displayRunId || d.runId; })
    .attr('data-project', function(d) { return d.project || ''; })
    .attr('data-pathname', function(d) { return d.pathName; })
    .attr('data-pathrun', function(d) { return d.pathRun; });
  compareSampleList.select('.compareSampleAliasInput')
    .attr('placeholder', function(d) { return d.id; })
    .attr('title', function(d) { return 'Shared name: ' + d.id; })
    .attr('aria-label', function(d) { return 'Browser name for ' + d.id + ' in run ' + (d.displayRunId || d.runId); })
    .each(function(d) {
      if (document.activeElement !== this) {
        this.value = compareSampleNames[compareSampleOrderKey(d.pathRun, d.pathName)] || '';
      }
    });
  compareSampleList.select('.compareSampleNameButton')
    .attr('aria-label', function(d) { return 'Open Dashboard for ' + d.id; })
    .on('click', function(d) {
              var sampleName = d.pathName;
              var runId = d.pathRun;

              socket.emit('selected-dashboard-sample',{
                clientId: uuid,
                name: sampleName,
                runId: runId
              });

              activeSidebarIcon($("#dashboard-item"));
              currentPage = "Dashboard";
              $("h1#pageTitle").text("Dashboard");
              $("#response").load("/dashboard.html", function(){
                initialiseDashboardPage();
              });

            });
  compareSampleList.select('.compareSampleRun')
    .text(function(d) { return d.displayRunId || d.runId; })
    .attr('title', function(d) { return d.displayRunId || d.runId; });
  compareSampleList.select('.compareSampleProject')
    .text(function(d) { return d.projectName || d.project || '—'; })
    .attr('title', function(d) { return (d.projectNames || d.projects || []).join(', '); });
  compareSampleList.select('.compareSampleBarcode')
    .text(function(d) { return formatBarcodeLabel(d.barcode); });
  compareSampleList.select('.compareSampleGroupInput')
    .attr('aria-label', function(d) { return 'Group for ' + d.id + ' in run ' + (d.displayRunId || d.runId); })
    .each(function(d) {
      if (document.activeElement !== this) this.value = compareSampleGroupValue(d.pathRun, d.pathName);
    });
  compareSampleList.select('.compareSampleGroupReset')
    .attr('aria-label', function(d) { return 'Reset group for ' + d.id + ' to project default'; });
  updateCompareGroupResetControls();
  updateCompareSampleSummary();
  updateCompareMetadataGroupingOptions();
};

var newCompareTreeData = false;

socket.on('compare-tree-response', function(treeData, requestInfo) {
  if(currentPage=="Compare") {

  compareTreeDataGlobal = treeData;
  let yieldCheck = true;

  for (const sample of treeData) {
    if (!sample.tree.hasOwnProperty("treeYield")) {
      yieldCheck = false;
      break;
    }
  }

  if (yieldCheck) {
    $("#plotLevelSelectorMenu > a[data-id='base']").show();
  } else {
    $("#plotLevelSelectorMenu > a[data-id='base']").hide();
  }

  newCompareTreeData = true;
  plotLevelSelectorChanged = true;
  updateComparePlots(compareTreeDataGlobal,true);
  requestCompareOrdination();
  requestCompareDendrogram();
  requestCompareDistanceMatrix();
  renderCompareTaxonCorrelation();
  renderCompareCooccurrence();
  renderCompareUpSet();
  newCompareTreeData = false;
  plotLevelSelectorChanged = false;
} else if (currentPage === 'Samples' && exportRequestPending &&
    requestInfo && requestInfo.lca === 'lca_' + exportCardObject.lca) {
  makeAssignmentExportData(treeData);
}
});

socket.on('tree-update-available', request => {
  if(currentPage=="Compare") {
    socket.emit('compare-tree-request',{
      clientId: uuid,
      lca: "lca_"+lcaAbundanceCompare
    });
  };
});


socket.on('compare-accumulation-response', function(data) {

  if (!compareAccumulationDataAvailable) {
    $("#accumulationChartRow").css('display', 'flex');
    initialiseCompareAccumulation();
    compareAccumulationDataAvailable = true;
  }
  rareData = data;
  $('#no-data-accumulation').addClass('d-none');
  plotRarefactionCompare(rareData);

});

socket.on('accumulation-update-available', request => {
  if(currentPage=="Compare") {
    socket.emit('compare-accumulation-request',{
      clientId: uuid,
      rank:taxonomicRankSelectedTextLowerCase,
      lca: "lca_"+lcaAbundanceCompare
    });
  };
});


  var newCompareTree = {};

var rawAmrData;

socket.on('amr-update-available', request => {
  if(currentPage=="Compare") {
    socket.emit('compare-amr-request',{
      clientId: uuid
    });
  };
});

socket.on('compare-amr-response', function(amrData) {
  rawAmrData = amrData;
  var hasAmrHits = Array.isArray(amrData) && amrData.some(function(sample) {
    return sample && sample.data && Array.isArray(sample.data.geneList) && sample.data.geneList.length > 0;
  });
  if (!hasAmrHits) {
    $('#compareAmrEmpty .card-body').text('None of the selected samples have AMR results.');
    $('#compareAmrEmpty').prop('hidden', false);
    $('#compareAmrHmRow').hide();
    return;
  }
  $('#compareAmrEmpty').prop('hidden', true);
  $('#compareAmrHmRow').show();
  if (!compareAmrDataAvailable) {
    initialiseAmrHm();
    compareAmrDataAvailable = true;
  }

  updateAmrPlots(rawAmrData);
});

function buildCompareTree(data){

  newCompareTree = {};
  var newCompareTreeTaxa = [];
  var group = selectedTaxonomicGroup;
  compareTreeSampleNodes = {};

    for (var sample of data) {
      // var tree = sample.tree;
      var tree = TaxonomicGroups.filterTree(sample.tree[plotLevelSelectedCompareTreeName], group);

      var sampleRun = sample.jsonId + "_" + sample.jsonRunId;
      var nodes = d3.layout.tree().nodes(tree);
      compareTreeSampleNodes[sampleRun] = nodes;

      var sampleAssignedReadTotal = d3.sum(nodes, function(d) { return d.value; });

      function recursiveTreeCheck(d) {
        var taxa = d.ncbiID;
        var proportion = sampleAssignedReadTotal ? d.value/sampleAssignedReadTotal : 0;
        var summedProportion = sampleAssignedReadTotal ? d.summedValue/sampleAssignedReadTotal : 0;
        if(!newCompareTreeTaxa.includes(taxa)){
          newCompareTreeTaxa.push(taxa);

          if(taxa == 1){
            newCompareTree = {
              depth:d.depth,
              name:d.name,
              ncbiID:1,
              rank:d.rank,
              ncbiRank:d.ncbiRank,
              values: []
            };
            newCompareTree.values.push({sampleId: sample.jsonId, runId: sample.jsonRunId, readCount:d.value, summedCount:d.summedValue, proportion:proportion, summedProportion:summedProportion});
          } else {
            function addTaxaToTree(treeNode,newTaxa){
              if (newTaxa.parent.ncbiID == treeNode.ncbiID){
                if (!treeNode.hasOwnProperty("children")){
                  treeNode.children = [];
                };
                var newCompareTreeNode = {
                  depth:newTaxa.depth,
                  name:newTaxa.name,
                  ncbiID:newTaxa.ncbiID,
                  rank:newTaxa.rank,
                  ncbiRank:newTaxa.ncbiRank,
                  values: []
                };
                newCompareTreeNode.values.push({sampleId: sample.jsonId, runId: sample.jsonRunId, readCount:d.value, summedCount:d.summedValue, proportion:proportion, summedProportion:summedProportion});
                treeNode.children.push(newCompareTreeNode);


              } else if (treeNode.children){
                treeNode.children.forEach(function(c){
                    addTaxaToTree(c,newTaxa);
                  });
              }

            }
            addTaxaToTree(newCompareTree,d);
          };

        } else {
          function updateTaxaInTree(treeNode,newTaxa){
            if (newTaxa.ncbiID == treeNode.ncbiID){

              treeNode.values.push({sampleId: sample.jsonId, runId: sample.jsonRunId, readCount:d.value, summedCount:d.summedValue, proportion:proportion, summedProportion:summedProportion});

            } else if (treeNode.children){
              treeNode.children.forEach(function(c){
                  updateTaxaInTree(c,newTaxa);
                });
            }

          }
          updateTaxaInTree(newCompareTree,d);
        };

        if (d.children) {
          d.children.forEach(function(c){
              recursiveTreeCheck(c);
            });
        }
      };
      recursiveTreeCheck(tree);

      compareTreeSampleNodes[sampleRun] = nodes.sort(function(a, b) {
          return b.summedValue - a.summedValue;
      });



    }

    newCompareTree.x0 = 0;
    newCompareTree.y0 = 0;


          function recursiveMissingValueSet(d) {

            for (var sample of sortCompareNameArray) {

              if (d.values.findIndex(e => e.sampleId == sample.name && e.runId == sample.runId) == -1) {
                d.values.push({sampleId: sample.name, runId: sample.runId, readCount:0, summedCount:0, proportion:0, summedProportion:0});
              }
            }

            if (d.children) {
              d.children.forEach(function(c){
                  recursiveMissingValueSet(c);
                });
            }
          };

          recursiveMissingValueSet(newCompareTree);

}

// function requestCompareAmrData(){
//
//   socket.emit('compare-amr-request',{
//     clientId: uuid
//   });
//
// }

var compareAmrData;
var compareAmrCategoryReferenceDataArray = [];
// var compareAmrGeneArrays;
var compareAmrHmGenes;
var compareAmrHmGenesSnAvailable = true;

function updateAmrPlots(amrData){

  compareAmrCategoryReferenceDataArray = [];
  compareAmrData = {};
  // compareAmrGeneArrays = [];
  compareAmrHmGenes = [];
  compareAmrHmGenesSnAvailable = true;
  formattedAmrData = [];

  for (var sample of amrData) {

    var id;
    var runId;

  for (var sampleData of selectedCompareMetaDataArray) {
    if (sample.id == sampleData.pathName && sample.runId == sampleData.pathRun) {
      id = sampleData.id;
      runId = sampleData.runId;
    }
  };


  if (sample.data.geneList.length > 0) {
    if (!sample.data.geneList[0].hasOwnProperty("shortName")){
      compareAmrHmGenesSnAvailable = false;
    }

    var geneDataArray = [];

      for (const gene of sample.data.geneList) {
        var aroNum = gene.cardId.split(":")[1];

        if (!compareAmrData.hasOwnProperty(aroNum)){
          compareAmrData[aroNum] = {
            name: gene.name,
            resMech: gene.resistanceMechanism,
            geneFam: gene.geneFamily,
            drugClass: gene.drugClass,
            shortName: gene.shortName,
            values: {}
          };
        };



          var highestChunk = 0;
          for (const [chunk, count] of Object.entries(gene.count)) {
            if (chunk > highestChunk) {
              var highestChunk = chunk;
            }
          }
          var totalCountAtChunk = gene.count[highestChunk];

          var speciesCounts = [];

          if (Array.isArray(gene.species)){
            for (const speciesObject of gene.species) {
              var species = speciesObject.name;
              var counts = speciesObject.chunkCounts;
              var speciesCountAtChunk;
              if (counts.hasOwnProperty(highestChunk)) {
                speciesCountAtChunk = counts[highestChunk];
              } else {
                var highestSpeciesChunk = 0;
                for (const [chunk, count] of Object.entries(counts)) {
                  if (chunk > highestSpeciesChunk) {
                    var highestSpeciesChunk = chunk;
                  }
                }
                speciesCountAtChunk = counts[highestSpeciesChunk];
              }

                speciesCounts.push(species+" ("+speciesCountAtChunk+")");

            }
          } else {

            for (const [species, counts] of Object.entries(gene.species)) {
              var speciesCountAtChunk;
              if (counts.hasOwnProperty(highestChunk)) {
                speciesCountAtChunk = counts[highestChunk];
              } else {
                var highestSpeciesChunk = 0;
                for (const [chunk, count] of Object.entries(counts)) {
                  if (chunk > highestSpeciesChunk) {
                    var highestSpeciesChunk = chunk;
                  }
                }
                speciesCountAtChunk = counts[highestSpeciesChunk];
              }

                speciesCounts.push(species+" ("+speciesCountAtChunk+")");
            }
          }



          speciesCounts.sort(function(a, b) {
            var regExp = /\(([^)]*)\)[^(]*$/;
            var countA = parseInt(regExp.exec(a)[1]);
            var countB = parseInt(regExp.exec(b)[1]);
            if (countA > countB) {
              return -1;
            } else if (countA < countB) {
              return 1;
            }
            return 0;
          });

          var geneData = {
            name: gene.name,
            aro: aroNum,
            resMech: gene.resistanceMechanism,
            geneFam: gene.geneFamily,
            drugClass: gene.drugClass,
            shortName: gene.shortName,
            count: totalCountAtChunk
          }

          geneDataArray.push(geneData);

        assignToObject(compareAmrData, [aroNum, 'values', runId, id, 'count'], totalCountAtChunk);
        assignToObject(compareAmrData, [aroNum, 'values', runId, id, 'species'], speciesCounts);
      };

      topNCompareAmrHm(id,runId,geneDataArray,compareAmrHmTopN);
  }


  }


orderedAmrHmData = [];

  for (const sample of sortCompareNameArray){
    for (const sampleData of formattedAmrData) {
      if (sampleData.sample == sample.name && sampleData.runId == sample.runId) {
        orderedAmrHmData.push(sampleData);
      }
    }
  }




plotAmrHm(orderedAmrHmData,compareAmrHmGenes);


}

function reorderAmrHm(){

  if (Array.isArray(formattedAmrData)) {
  orderedAmrHmData = [];

  for (const sample of sortCompareNameArray){


      for (const sampleData of formattedAmrData) {
        if (sampleData.sample == sample.name && sampleData.runId == sample.runId) {
          orderedAmrHmData.push(sampleData);
        }
      }
  }

  plotAmrHm(orderedAmrHmData,compareAmrHmGenes);

  }

}

var formattedAmrData;
var orderedAmrHmData;

function topNCompareAmrHm(sample,run,data,threshold){

  var plotCountsArray = [];
  var sampleAmrReadCount = 0;

  for (const [i,gene] of data.entries()) {

    var genePlotByArray;
    var geneCountAtChunk = gene.count;

    if (compareAmrHmPlotBy == "cardId"){
      if (gene.hasOwnProperty("shortName")){
        genePlotByArray = [gene.shortName];
      } else {
        genePlotByArray = [gene.aro];
      }
    } else {
      genePlotByArray = gene[compareAmrHmPlotBy].split(";");
    }

    sampleAmrReadCount += geneCountAtChunk;

      for (let element of genePlotByArray) {
        element = capitaliseFirstLetter(element);
        var elementIndex = findWithAttr(plotCountsArray, "name", element);
        if(elementIndex != -1){
          plotCountsArray[elementIndex]["count"] += geneCountAtChunk;
        } else {
          plotCountsArray.push({
            name: element,
            count: geneCountAtChunk
          })
        }
      };
  };




  plotCountsArray.sort(function(a, b) {
      return b.count - a.count;
  });


  for (const [i,element] of plotCountsArray.entries()) {
    var categoryIndex = findWithAttr(compareAmrCategoryReferenceDataArray, "category", element.name);
    if(categoryIndex == -1){
      compareAmrCategoryReferenceDataArray.push({
        category: element.name,
        values:[{
          sample: sample,
          run: run,
          count: element.count,
          proportion: element.count/sampleAmrReadCount
        }]
      })
    } else {
      compareAmrCategoryReferenceDataArray[categoryIndex]["values"].push({
        sample: sample,
        run: run,
        count: element.count,
        proportion: element.count/sampleAmrReadCount
      });
    }

    if(i < threshold) {
      element.category = element.name;
    } else {
      element.category = "Other";
    };
  };


  var topCategoryArray = d3.nest()
      .key(function(d) {
          return d.category;
      })
      .rollup(function(v) {
          return d3.sum(v, function(d) {
              return d.count;
          });
      })
      .entries(plotCountsArray)
      .map(function(g) {
          return {
              label: g.key,
              value: g.values
          }
      })
      .sort(function(a, b) {
          return b.value - a.value
      });

      // var sampleAmrReadCount = d3.sum(topCategoryArray, function(d) {
      //     return d.value;
      // });

      var sampleDataArray = {sample:sample,totalAmrReadCount:sampleAmrReadCount,runId:run};


      topCategoryArray.forEach(function(d) {
        var proportion = d.value/sampleAmrReadCount;
          sampleDataArray[d.label] = {value:d.value,proportion:proportion};

        if (!compareAmrHmGenes.includes(d.label)){
          compareAmrHmGenes.push(d.label);
        }
      });

  formattedAmrData.push(sampleDataArray);


  // data.sort(function(a, b) {
  //     return b.count - a.count
  // })
  //
  // var topAmrArray = [];
  //
  // for (const [i,amr] of data.entries()) {
  //
  //   var thresholdGroup;
  //
  //   if(i < threshold) {
  //     thresholdGroup = amr.aro;
  //   } else {
  //     thresholdGroup = "Other";
  //   };
  //
  //   topAmrArray.push({
  //     name: amr.name,
  //     aro: amr.aro,
  //     resMech: amr.resMech,
  //     geneFam: amr.geneFam,
  //     drugClass: amr.drugClass,
  //     count: amr.count,
  //     thresholdGroup: thresholdGroup
  //   });
  //
  // };
  //
  // var topAmrArrayNested = d3.nest()
  //     .key(function(d) {
  //         return d.thresholdGroup;
  //     })
  //     .rollup(function(v) {
  //       return {
  //         thresholdGroup: v[0].thresholdGroup,
  //         name: rollupValue(v,"name"),
  //         value: d3.sum(v, function(d) {
  //           return d.count;
  //       })
  //     }
  //     })
  //     .entries(topAmrArray)
  //     .map(function(g) {
  //         return {
  //             label: g.values.thresholdGroup,
  //             value: g.values.value,
  //             name: g.values.name
  //         }
  //     })
  //     .sort(function(a, b) {
  //         return b.value - a.value
  //     });


      // var sampleAmrReadCount = d3.sum(topAmrArrayNested, function(d) {
      //     return d.value;
      // });
      //
      // var sampleDataArray = {sample:sample,totalAmrReadCount:sampleAmrReadCount,runId:run};


  //     topAmrArrayNested.forEach(function(d) {
  //       var proportion = d.value/sampleAmrReadCount;
  //         sampleDataArray[d.label] = {value:d.value,proportion:proportion};
  //
  //       if (!compareAmrHmGenes.includes(d.label)){
  //         compareAmrHmGenes.push(d.label);
  //       }
  //     });
  //
  // formattedAmrData.push(sampleDataArray);

}

function generateCompareAmrCsv(data) {
  var dataArray = [];
  var header = [];

  if (compareAmrHmPlotBy == "cardId"){

    header.push('Name','ARO','Resistance mechanism','Gene family','Drug class');
    for (var sample of sortCompareNameArray) {
      var sampleNameRunCount = sample.name + " (" + sample.runId + ") Read count";
      header.push(sampleNameRunCount);
    };
    for (var sample of sortCompareNameArray) {
      var sampleNameRunSpecies = sample.name + " (" + sample.runId + ") Walkout species";
      header.push(sampleNameRunSpecies);
    };
    dataArray.push(header);
    for (const [key, value] of Object.entries(data)) {
      if (key !== "n/a") {
        var keyRow = [];
        keyRow.push(value.name);
        keyRow.push(key);
        keyRow.push(value.resMech);
        keyRow.push(value.geneFam);
        keyRow.push(value.drugClass);
        for (var sample of sortCompareNameArray) {
          if (checkNested(value.values, sample.runId, sample.name)) {
            keyRow.push((value["values"][sample.runId][sample.name]['count']).toString());
          } else {
            keyRow.push('0');
          };
        };
        for (var sample of sortCompareNameArray) {
          if (checkNested(value.values, sample.runId, sample.name)) {
            keyRow.push((value["values"][sample.runId][sample.name]['species'].join(';')));
          } else {
            keyRow.push('n/a');
          };
        };
        dataArray.push(keyRow);
      };
    };

  } else {
    data = compareAmrCategoryReferenceDataArray;

    header.push('Name');
    for (var sample of sortCompareNameArray) {
      var sampleNameRunCount = sample.name + " (" + sample.runId + ") Read count";
      header.push(sampleNameRunCount);
    };
    for (var sample of sortCompareNameArray) {
      var sampleNameRunSpecies = sample.name + " (" + sample.runId + ") Read %";
      header.push(sampleNameRunSpecies);
    };
    dataArray.push(header);

    for (const category of data) {
      var keyRow = [];
      var propVals = [];
      keyRow.push(category.category);
      for (var sample of sortCompareNameArray) {

        var foundSample = category["values"].find(obj => obj.sample === sample.name && obj.run === sample.runId);
        if (foundSample) {
          keyRow.push(foundSample.count.toString());
          propVals.push(foundSample.proportion.toFixed(10));
        } else {
          keyRow.push('0');
          propVals.push('0');
        };
      };
      keyRow.push(...propVals);
      dataArray.push(keyRow);
    }


  }


  var csvString = '';
  dataArray.forEach(function(infoArray, index) {
    var dataString = infoArray.join(',');
    csvString += index < dataArray.length-1 ? dataString + '\n' : dataString;
  });
  return csvString;
};

socket.on('abundance-options-response', function(data) {
  if (data.page !== 'compare' || currentPage !== 'Compare') return;
  var previous = lcaAbundanceCompare;
  var availableCutoff = updateMinimumAbundanceButtons(
    '#minimumAbundanceButtonCompare', data.lcas, lcaAbundanceCompareUnformatted
  );
  if (!availableCutoff) return;
  lcaAbundanceCompare = availableCutoff;
  lcaAbundanceCompareUnformatted = $('#minimumAbundanceButtonCompare>button.active').text();
  if (previous !== lcaAbundanceCompare) {
    socket.emit('compare-tree-request', { clientId: uuid, lca: 'lca_' + lcaAbundanceCompare });
    socket.emit('compare-accumulation-request', {
      clientId: uuid, rank: taxonomicRankSelectedTextLowerCase, lca: 'lca_' + lcaAbundanceCompare
    });
  }
});
