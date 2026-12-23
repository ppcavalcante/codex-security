"""Mypy symbol resolution joined to exact source AST starts, never line/name alone."""
import ast, json, os, sys

config=json.load(sys.stdin)
sys.path.insert(0,config['oracleDirectory'])
import resolve
from mypy.modulefinder import BuildSource
from mypy.nodes import FUNC_NO_INFO
from mypy.traverser import TraverserVisitor

root=os.path.abspath(config['root'])
texts={file:open(os.path.join(root,file),encoding='utf-8',newline='').read() for file in config['files']}
starts={file:[0] for file in texts}
syntax={};function_index={};call_index={}
for file,text in texts.items():
    raw=text.encode()
    starts[file]+=[n+1 for n,b in enumerate(raw) if b==10]
    tree=ast.parse(text,filename=file);syntax[file]=tree
    functions={};calls={}
    for node in ast.walk(tree):
        if isinstance(node,(ast.FunctionDef,ast.AsyncFunctionDef,ast.Call)):
            start=starts[file][node.lineno-1]+node.col_offset
            (calls if isinstance(node,ast.Call) else functions).setdefault(start,[]).append(node)
    function_index[file]=functions;call_index[file]=calls

def span(file,node):
    return {'file':file,'start':starts[file][node.lineno-1]+node.col_offset,'end':starts[file][node.end_lineno-1]+node.end_col_offset}

def source_node(file,node,index):
    start=starts[file][node.line-1]+node.column
    choices=index[file].get(start,[])
    if len(choices)>1 and node.end_line is not None and node.end_column is not None:
        end=starts[file][node.end_line-1]+node.end_column
        choices=[n for n in choices if span(file,n)['end']==end]
    if len(choices)!=1:
        raise RuntimeError(f'No unique exact source anchor at {file}:{node.line}:{node.column}')
    return choices[0]

def parameters(file,fn):
    out=[];pos=fn.args.posonlyargs+fn.args.args
    for i,arg in enumerate(pos):
        out.append({'name':arg.arg,'kind':'defaulted' if i>=len(pos)-len(fn.args.defaults) else 'positional','source':span(file,arg)})
    if fn.args.vararg:out.append({'name':fn.args.vararg.arg,'kind':'variadic','source':span(file,fn.args.vararg)})
    for arg in fn.args.kwonlyargs:out.append({'name':arg.arg,'kind':'keyword-only','source':span(file,arg)})
    if fn.args.kwarg:out.append({'name':fn.args.kwarg.arg,'kind':'variadic','source':span(file,fn.args.kwarg)})
    return out

modules={file[:-3].replace('/','.') : file for file in texts}
result=resolve.build([BuildSource(os.path.join(root,file),mod,base_dir=root) for mod,file in modules.items()],'darwin',(3,14))
if result.errors:raise RuntimeError('\n'.join(result.errors))
definitions={}
class Definitions(TraverserVisitor):
    def __init__(self,file):self.file=file
    def visit_func_def(self,node):
        if node.info is FUNC_NO_INFO:
            source=source_node(self.file,node,function_index)
            definitions[node]={'name':node.fullname,'source':span(self.file,source),'parameters':parameters(self.file,source)}
        super().visit_func_def(node)
for mod,file in modules.items():result.files[mod].accept(Definitions(file))
class Calls(TraverserVisitor):
    def __init__(self,file):self.file=file
    def visit_call_expr(self,node):
        original=source_node(self.file,node,call_index)
        target=definitions.get(getattr(node.callee,'node',None))
        args=[{'kind':'spread' if isinstance(arg,ast.Starred) else 'positional','source':span(self.file,arg)} for arg in original.args]
        args += [{'kind':'named' if kw.arg is not None else 'spread','name':kw.arg,'source':span(self.file,kw.value)} for kw in original.keywords]
        print(json.dumps({'language':'python','backend':'mypy-symbol-and-source-ast','dispatch':'static-declaration' if target else 'unresolved','receiver':'none' if target else 'unresolved','call':span(self.file,original),'arguments':args,'target':target,'gaps':[] if target else ['callee-is-not-a-direct-project-function-declaration']}))
        super().visit_call_expr(node)
for mod,file in modules.items():result.files[mod].accept(Calls(file))
