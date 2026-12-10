(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.TaxonomicGroups = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  const groups = {
    Bacteria: ['2'],
    Archaea: ['2157'],
    Fungi: ['4751'],
    Plants: ['33090'],
    Animals: ['33208'],
    Viruses: ['10239'],
    Eukaryota: ['2759'],
    Prokaryota: ['2', '2157']
  };
  const broadGroups = ['Bacteria', 'Archaea', 'Fungi', 'Plants', 'Animals', 'Viruses'];
  const broadById = new Map(broadGroups.map(group => [groups[group][0], group]));

  function rootIds(group) {
    return Object.prototype.hasOwnProperty.call(groups, group) ? groups[group] : [];
  }

  function children(node) {
    return node.children || node._children || [];
  }

  function forEachInGroup(tree, group, visit) {
    const roots = rootIds(group);
    if (!tree) return;
    function walk(node, included) {
      const matches = included || roots.includes(String(node.ncbiID));
      visit(node, matches);
      children(node).forEach(child => walk(child, matches));
    }
    walk(tree, !roots.length);
  }

  function filterTree(tree, group) {
    const roots = rootIds(group);
    if (!tree || !roots.length) return tree;
    // Keep a root for plots that expect taxon 1. Attach each matching clade once.
    const branches = [];
    function findBranches(node) {
      if (roots.includes(String(node.ncbiID))) branches.push(cloneBranch(node));
      else children(node).forEach(findBranches);
    }
    function cloneBranch(node) {
      const result = { ...node };
      delete result.parent;
      delete result._children;
      if (children(node).length) result.children = children(node).map(cloneBranch);
      return result;
    }
    findBranches(tree);
    return {
      name: 'root', ncbiID: 1, rank: 0, ncbiRank: tree.ncbiRank, value: 0, yield: 0,
      summedValue: branches.reduce((total, branch) => total + (Number(branch.summedValue) || 0), 0),
      summedYield: branches.reduce((total, branch) => total + (Number(branch.summedYield) || 0), 0),
      children: branches
    };
  }

  return { groups, rootIds, broadGroups, filterTree, forEachInGroup,
    broadGroup(id) { return broadById.get(String(id)); } };
});
