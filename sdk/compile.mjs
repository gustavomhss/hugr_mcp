// Treat a submitted expression as data. Never transpile or run its source.
import ts from 'typescript';
import {fileURLToPath} from 'node:url';
import {query,from} from './index.mts';

const options={noEmit:true,types:[],target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.NodeNext,
  strict:true,skipLibCheck:true,allowImportingTsExtensions:true};
const file=fileURLToPath(new URL('expression.mts',import.meta.url));
function check(source){
  const host=ts.createCompilerHost(options);
  const read=host.getSourceFile.bind(host);
  host.getSourceFile=(name,...rest)=>name===file?source:read(name,...rest);
  const program=ts.createProgram([file],options,host);
  const diagnostics=ts.getPreEmitDiagnostics(program);
  if(diagnostics.length){
    throw Error(diagnostics.slice(0,4).map(d=>'TS'+d.code+' '+ts.flattenDiagnosticMessageText(d.messageText,' ')).join('\n').slice(0,1600));
  }
}
function ensure(ok){
  if(!ok)throw Error('Expected query({alias: from("id").on(...).where(...)}, {column:"alias.path"}, {pageSize:4}) with literal arguments only');
}
function literal(node){
  if(ts.isStringLiteral(node))return node.text;
  if(node.kind===ts.SyntaxKind.TrueKeyword)return true;
  if(node.kind===ts.SyntaxKind.FalseKeyword)return false;
  const negative=ts.isPrefixUnaryExpression(node)&&node.operator===ts.SyntaxKind.MinusToken;
  const n=negative?node.operand:node;
  ensure(ts.isNumericLiteral(n)&&Number.isFinite(Number(n.text)));
  return (negative?-1:1)*Number(n.text);
}
function object(node,decode){
  ensure(ts.isObjectLiteralExpression(node));
  const out={};
  for(const prop of node.properties){
    ensure(ts.isPropertyAssignment(prop)&&(ts.isIdentifier(prop.name)||ts.isStringLiteral(prop.name)));
    const key=prop.name.text;
    ensure(!(key in out));
    out[key]=decode(prop.initializer);
  }
  return out;
}
function call(node){
  ensure(ts.isCallExpression(node)&&!node.questionDotToken&&!node.typeArguments);
  return node.expression;
}
function source(node,depth=0){
  ensure(depth<64);
  const fn=call(node), args=node.arguments.map(literal);
  if(ts.isIdentifier(fn)&&fn.text==='from'){
    ensure(args.length===1&&typeof args[0]==='string');
    return from(args[0]);
  }
  ensure(ts.isPropertyAccessExpression(fn)&&!fn.questionDotToken);
  const method=fn.name.text;
  ensure(['on','where','require','metric'].includes(method));
  return source(fn.expression,depth+1)[method](...args);
}
export function compileSdk(text,{explain=false}={}){
  ensure(typeof text==='string'&&Buffer.byteLength(text)<=32768&&!/\/\/\/|@ts-|sourceMappingURL/i.test(text));
  const code='import {query,from} from "./index.mts";\nexport default '+text.trim();
  const ast=ts.createSourceFile(file,code,options.target,true);
  ensure(!ast.parseDiagnostics.length&&ast.statements.length===2&&ts.isExportAssignment(ast.statements[1]));
  const root=ast.statements[1].expression,fn=call(root);
  ensure(ts.isIdentifier(fn)&&fn.text==='query'&&root.arguments.length===3);
  const [bindings,select,opts]=root.arguments;
  if(explain){
    if(!ts.isObjectLiteralExpression(bindings))throw Error('Argument 1 must map each alias to a from(...) chain.');
    if(!ts.isObjectLiteralExpression(select))throw Error('Argument 2 must be an object mapping each output name to "alias.path". Replace the column list with {columnName:"alias.path"}.');
    if(!ts.isObjectLiteralExpression(opts))throw Error('Argument 3 must specify {pageSize:N}. Use maxRows separately for a many-to-many bound.');
  }
  const plan=query(object(bindings,source),object(select,literal),object(opts,literal));
  check(ast);
  return plan;
}
