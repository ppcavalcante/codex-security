import com.sun.source.tree.*;
import com.sun.source.util.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.tools.*;
import javax.lang.model.element.*;

// Uses only javac parse/analyze, with annotation processing and generation off.
public class BindingJava {
 static Path root; static Trees trees;
 static Map<String,String> sources=new HashMap<>();
 static Set<String> selected=new HashSet<>();
 static Map<String,Object> span(CompilationUnitTree unit,Tree node){
  String file=Path.of(unit.getSourceFile().toUri()).toAbsolutePath().normalize().toString();
  String source=sources.get(file);long start=trees.getSourcePositions().getStartPosition(unit,node),end=trees.getSourcePositions().getEndPosition(unit,node);
  if(source==null||start<0||end<start)throw new IllegalStateException("No exact selected source span");
  return Map.of("file",root.relativize(Path.of(file)).toString().replace('\\','/'),"start",source.substring(0,(int)start).getBytes(StandardCharsets.UTF_8).length,"end",source.substring(0,(int)end).getBytes(StandardCharsets.UTF_8).length);
 }
 static String json(Object value){
  if(value==null)return "null";
  if(value instanceof String s){StringBuilder b=new StringBuilder("\"");for(char c:s.toCharArray()){switch(c){case '"':b.append("\\\"");break;case '\\':b.append("\\\\");break;case '\n':b.append("\\n");break;case '\r':b.append("\\r");break;case '\t':b.append("\\t");break;default:if(c<32)b.append(String.format("\\u%04x",(int)c));else b.append(c);}}return b.append('"').toString();}
  if(value instanceof Map<?,?> m){List<String> values=new ArrayList<>();for(var e:m.entrySet())values.add(json(e.getKey().toString())+":"+json(e.getValue()));return "{"+String.join(",",values)+"}";}
  if(value instanceof Iterable<?> values){List<String> out=new ArrayList<>();for(var v:values)out.add(json(v));return "["+String.join(",",out)+"]";}
  return value.toString();
 }
 public static void main(String[] args)throws Exception{
  root=Path.of(args[0]).toAbsolutePath().normalize();List<java.io.File> files=new ArrayList<>();
  for(int n=1;n<args.length;n++){Path p=root.resolve(args[n]).normalize();sources.put(p.toString(),Files.readString(p));selected.add(p.toString());files.add(p.toFile());}
  JavaCompiler compiler=ToolProvider.getSystemJavaCompiler();DiagnosticCollector<JavaFileObject> diagnostics=new DiagnosticCollector<>();
  try(StandardJavaFileManager manager=compiler.getStandardFileManager(diagnostics,null,StandardCharsets.UTF_8)){
   JavacTask task=(JavacTask)compiler.getTask(null,manager,diagnostics,List.of("-proc:none","-implicit:none","-classpath","","-sourcepath","","--release","27"),null,manager.getJavaFileObjectsFromFiles(files));
   List<CompilationUnitTree> units=new ArrayList<>();for(var u:task.parse())units.add(u);task.analyze();trees=Trees.instance(task);
   for(var diagnostic:diagnostics.getDiagnostics())if(diagnostic.getKind()==Diagnostic.Kind.ERROR)throw new IllegalStateException(diagnostic.toString());
   for(var unit:units)new TreePathScanner<Void,Void>(){
    @Override public Void visitMethodInvocation(MethodInvocationTree call,Void ignored){
     if(trees.getSourcePositions().getStartPosition(unit,call)<0||trees.getSourcePositions().getEndPosition(unit,call)<0)return super.visitMethodInvocation(call,ignored);
     var element=trees.getElement(getCurrentPath());Map<String,Object> target=null;List<String> gaps=new ArrayList<>();
     if(element instanceof ExecutableElement method&&method.getModifiers().contains(Modifier.STATIC)){
      TreePath targetPath=trees.getPath(method);
      if(targetPath!=null&&targetPath.getLeaf() instanceof MethodTree declaration&&selected.contains(Path.of(targetPath.getCompilationUnit().getSourceFile().toUri()).toAbsolutePath().normalize().toString())){
       List<Object> parameters=new ArrayList<>();int index=0;
       for(var parameter:declaration.getParameters()){parameters.add(Map.of("name",parameter.getName().toString(),"kind",method.isVarArgs()&&index==declaration.getParameters().size()-1?"variadic":"positional","source",span(targetPath.getCompilationUnit(),parameter)));index++;}
       target=Map.of("name",method.getEnclosingElement()+"."+method.getSimpleName(),"source",span(targetPath.getCompilationUnit(),declaration),"parameters",parameters);
      }
     }
     if(target==null)gaps.add("callee-is-not-a-direct-project-static-method");
     List<Object> arguments=new ArrayList<>();for(var argument:call.getArguments())arguments.add(Map.of("kind","positional","source",span(unit,argument)));
     Map<String,Object> result=new LinkedHashMap<>();result.put("language","java");result.put("backend","javac-element");result.put("dispatch",target!=null?"static-declaration":"unresolved");result.put("receiver",target!=null?"none":"unresolved");result.put("call",span(unit,call));result.put("arguments",arguments);result.put("target",target);result.put("gaps",gaps);System.out.println(json(result));
     return super.visitMethodInvocation(call,ignored);
    }
   }.scan(unit,null);
  }
 }
}
