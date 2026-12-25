/* OUR OWN TEST HELPER (not a test itself: run-tests.js runs *-test.js only). WHICH OF THE MODULE'S TOP-LEVEL NAMES DOES EACH
 * TOP-LEVEL STATEMENT USE, and does it use them while the page is being set up or only inside a function that runs later?
 * For tests/sellora-later-test.js: the border between the files in the page and the files that come later (src/app/LATER).
 *
 *   const { units, top } = analyze(ast, acornCode)
 *   top:   Map name → { unit }                    every top-level name of the code (const, let, var, class, function, import)
 *   units: [{ node, names, uses: Map name → { now, later, write } }]   one for each top-level statement, in order
 *          now:   used while the statement itself runs (also inside a function called on the spot, and inside a function
 *                 handed to forEach / map / filter / … on the spot)
 *          later: used only inside a function that runs when it is called
 *          write: assigned to
 * It follows JavaScript's own scopes (a parameter or a local with the same name hides the module's), so a name that is only a
 * local somewhere is never counted. `ast` is acorn's (ecmaVersion latest, sourceType module, ranges not needed). */
'use strict';

function patNames(p, out) {
  if (!p) return out;
  if (p.type === 'Identifier') out.push(p.name);
  else if (p.type === 'ObjectPattern') p.properties.forEach(q => patNames(q.type === 'RestElement' ? q.argument : q.value, out));
  else if (p.type === 'ArrayPattern') p.elements.forEach(e => patNames(e, out));
  else if (p.type === 'RestElement') patNames(p.argument, out);
  else if (p.type === 'AssignmentPattern') patNames(p.left, out);
  return out;
}
const isFn = n => n && (n.type === 'FunctionDeclaration' || n.type === 'FunctionExpression' || n.type === 'ArrowFunctionExpression');
const kids = n => {
  const out = [];
  for (const k of Object.keys(n)) {
    if (k === 'type' || k === 'start' || k === 'end' || k === 'loc' || k === 'range') continue;
    const v = n[k];
    if (Array.isArray(v)) v.forEach(x => { if (x && typeof x.type === 'string') out.push(x); });
    else if (v && typeof v.type === 'string') out.push(v);
  }
  return out;
};
/** The "var" names of a function body or of the module: every var under `node`, not inside a nested function. */
function varNames(node, out) {
  if (!node || isFn(node)) return out;
  if (node.type === 'VariableDeclaration' && node.kind === 'var') node.declarations.forEach(d => patNames(d.id, out));
  kids(node).forEach(k => varNames(k, out));
  return out;
}
/** The names a list of statements declares for its own block: let, const, class, function (and import). */
function blockNames(body, out) {
  for (const s of body || []) {
    if (!s) continue;
    if (s.type === 'VariableDeclaration' && s.kind !== 'var') s.declarations.forEach(d => patNames(d.id, out));
    else if ((s.type === 'FunctionDeclaration' || s.type === 'ClassDeclaration') && s.id) out.push(s.id.name);
    else if (s.type === 'ImportDeclaration') s.specifiers.forEach(x => out.push(x.local.name));
  }
  return out;
}
const SYNC_CALLS = new Set(['forEach', 'map', 'filter', 'reduce', 'reduceRight', 'some', 'every', 'find', 'findIndex', 'findLast', 'flatMap', 'sort']);

function analyze(ast) {
  const moduleNames = new Set([...blockNames(ast.body, []), ...ast.body.flatMap(s => varNames(s, []))]);
  const top = new Map(), units = [];
  ast.body.forEach(node => {
    const names = [];
    if (node.type === 'VariableDeclaration') node.declarations.forEach(d => patNames(d.id, names));
    else if ((node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') && node.id) names.push(node.id.name);
    else if (node.type === 'ImportDeclaration') node.specifiers.forEach(x => names.push(x.local.name));
    else varNames(node, names);   // a "var" inside a top-level block or loop
    const unit = { node, names, uses: new Map() };
    names.forEach(n => { if (!top.has(n)) top.set(n, { unit }); });
    units.push(unit);
  });

  let unit = null;
  const hidden = (scope, name) => { for (let s = scope; s; s = s.up) if (s.names.has(name)) return true; return false; };
  const use = (name, scope, late, write) => {
    if (!moduleNames.has(name) || hidden(scope, name)) return;
    const u = unit.uses.get(name) || { now: false, later: false, write: false };
    if (late) u.later = true; else u.now = true;
    if (write) u.write = true;
    unit.uses.set(name, u);
  };
  const sub = (up, names) => ({ up, names: new Set(names) });
  // A binding pattern: its names are declared elsewhere; only its default values and computed keys are code.
  const pattern = (p, scope, late) => {
    if (!p) return;
    if (p.type === 'ObjectPattern') p.properties.forEach(q => { if (q.type === 'RestElement') pattern(q.argument, scope, late); else { if (q.computed) visit(q.key, scope, late); pattern(q.value, scope, late); } });
    else if (p.type === 'ArrayPattern') p.elements.forEach(e => pattern(e, scope, late));
    else if (p.type === 'RestElement') pattern(p.argument, scope, late);
    else if (p.type === 'AssignmentPattern') { pattern(p.left, scope, late); visit(p.right, scope, late); }
  };
  // What is assigned to: a name of the module is written; anything else is ordinary code.
  const target = (t, scope, late) => {
    if (!t) return;
    if (t.type === 'Identifier') use(t.name, scope, late, true);
    else if (t.type === 'ObjectPattern') t.properties.forEach(q => { if (q.type === 'RestElement') target(q.argument, scope, late); else { if (q.computed) visit(q.key, scope, late); target(q.value, scope, late); } });
    else if (t.type === 'ArrayPattern') t.elements.forEach(e => target(e, scope, late));
    else if (t.type === 'RestElement') target(t.argument, scope, late);
    else if (t.type === 'AssignmentPattern') { target(t.left, scope, late); visit(t.right, scope, late); }
    else visit(t, scope, late);
  };
  // A function: its parameters, its "var"s and its body's own names hide the module's. `late`: does its code run later?
  const fn = (f, scope, late) => {
    const names = [];
    f.params.forEach(p => patNames(p, names));
    if (f.type !== 'ArrowFunctionExpression') names.push('arguments');
    if (f.type === 'FunctionExpression' && f.id) names.push(f.id.name);
    if (f.body.type === 'BlockStatement') { varNames(f.body, names); blockNames(f.body.body, names); }
    const s = sub(scope, names);
    f.params.forEach(p => pattern(p, s, late));
    if (f.body.type === 'BlockStatement') f.body.body.forEach(x => visit(x, s, late));
    else visit(f.body, s, late);
  };
  function visit(n, scope, late) {
    if (!n || typeof n.type !== 'string') return;
    switch (n.type) {
      case 'Identifier': use(n.name, scope, late, false); return;
      case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression': fn(n, scope, true); return;
      case 'CallExpression': case 'NewExpression': {
        const c = n.callee;
        const onTheSpot = isFn(c) && n.type === 'CallExpression';                                   // (() => { … })()
        const handed = c && c.type === 'MemberExpression' && !c.computed && c.property && SYNC_CALLS.has(c.property.name);   // list.forEach(x => …)
        if (onTheSpot) fn(c, scope, late); else visit(c, scope, late);
        n.arguments.forEach(a => { if (handed && isFn(a)) fn(a, scope, late); else visit(a, scope, late); });
        return;
      }
      case 'MemberExpression': visit(n.object, scope, late); if (n.computed) visit(n.property, scope, late); return;
      case 'Property': if (n.computed) visit(n.key, scope, late); visit(n.value, scope, late); return;
      case 'MethodDefinition': case 'PropertyDefinition':
        if (n.computed) visit(n.key, scope, late);
        if (n.value) { if (isFn(n.value)) fn(n.value, scope, true); else visit(n.value, scope, n.static ? late : true); }
        return;
      case 'ClassDeclaration': case 'ClassExpression': {
        const s = n.id ? sub(scope, [n.id.name]) : scope;
        visit(n.superClass, s, late);
        n.body.body.forEach(m => visit(m, s, late));
        return;
      }
      case 'VariableDeclaration': n.declarations.forEach(d => { pattern(d.id, scope, late); visit(d.init, scope, late); }); return;
      case 'AssignmentExpression': target(n.left, scope, late); if (n.operator !== '=' && n.left.type === 'Identifier') use(n.left.name, scope, late, false); visit(n.right, scope, late); return;
      case 'UpdateExpression': target(n.argument, scope, late); return;
      case 'BlockStatement': case 'StaticBlock': { const s = sub(scope, blockNames(n.body, [])); n.body.forEach(x => visit(x, s, late)); return; }
      case 'SwitchStatement': { visit(n.discriminant, scope, late); const s = sub(scope, blockNames(n.cases.flatMap(c => c.consequent), [])); n.cases.forEach(c => { visit(c.test, s, late); c.consequent.forEach(x => visit(x, s, late)); }); return; }
      case 'ForStatement': { const s = sub(scope, n.init && n.init.type === 'VariableDeclaration' && n.init.kind !== 'var' ? n.init.declarations.flatMap(d => patNames(d.id, [])) : []); visit(n.init, s, late); visit(n.test, s, late); visit(n.update, s, late); visit(n.body, s, late); return; }
      case 'ForInStatement': case 'ForOfStatement': {
        const decl = n.left.type === 'VariableDeclaration';
        const s = sub(scope, decl && n.left.kind !== 'var' ? n.left.declarations.flatMap(d => patNames(d.id, [])) : []);
        if (decl) n.left.declarations.forEach(d => pattern(d.id, s, late)); else target(n.left, s, late);
        visit(n.right, s, late); visit(n.body, s, late); return;
      }
      case 'CatchClause': { const s = sub(scope, patNames(n.param, [])); pattern(n.param, s, late); visit(n.body, s, late); return; }
      case 'LabeledStatement': visit(n.body, scope, late); return;
      case 'BreakStatement': case 'ContinueStatement': case 'MetaProperty': case 'ImportDeclaration': return;
      default: kids(n).forEach(k => visit(k, scope, late));
    }
  }
  const root = { up: null, names: new Set() };   // the module's own names are what we look for: nothing hides them here
  for (const u of units) {
    unit = u;
    const n = u.node;
    if (n.type === 'FunctionDeclaration') fn(n, root, true);
    else visit(n, root, false);
  }
  return { units, top };
}

module.exports = { analyze, patNames };
