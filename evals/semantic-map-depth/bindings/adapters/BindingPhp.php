<?php
declare(strict_types=1);

use PhpParser\Node;
use PhpParser\Node\Expr;
use PhpParser\Node\Stmt;
use PHPStan\Analyser\Scope;
use PHPStan\Analyser\ArgumentsNormalizer;
use PHPStan\Reflection\ReflectionProvider;
use PHPStan\Rules\Rule;
use PHPStan\Rules\RuleErrorBuilder;

/** @implements Rule<Node> */
final class BindingPhp implements Rule {
    private array $definitions = [];
    private array $files = [];
    private string $root;
    public function __construct(private ReflectionProvider $reflection) {
        $input = json_decode(file_get_contents(__DIR__ . '/manifest.json'), true, flags: JSON_THROW_ON_ERROR);
        $this->root = $input['root'];
        $parser = (new PhpParser\ParserFactory())->createForNewestSupportedVersion();
        foreach ($input['files'] as $file) {
            $path = $this->root . '/' . $file;
            $this->files[$path] = $file;
            $nodes = $parser->parse(file_get_contents($path));
            $traverser = new PhpParser\NodeTraverser();
            $traverser->addVisitor(new PhpParser\NodeVisitor\NameResolver());
            $nodes = $traverser->traverse($nodes);
            $finder = new PhpParser\NodeFinder();
            foreach ($finder->findInstanceOf($nodes, Stmt\Function_::class) as $fn) {
                $name = $fn->namespacedName->toString();
                $parameters = [];
                foreach ($fn->params as $param) {
                    $parameters[] = ['name'=>$param->var->name,'kind'=>$param->variadic?'variadic':($param->default !== null?'defaulted':($param->byRef?'by-reference':'positional')),'source'=>$this->span($file,$param)];
                }
                $this->definitions[strtolower($name)][] = ['name'=>$name,'source'=>$this->span($file,$fn),'parameters'=>$parameters];
            }
        }
    }
    private function span(string $file,Node $node): array {
        return ['file'=>$file,'start'=>$node->getStartFilePos(),'end'=>$node->getEndFilePos()+1];
    }
    public function getNodeType(): string { return Node::class; }
    public function processNode(Node $node,Scope $scope): array {
        if (!$node instanceof Expr\FuncCall || !isset($this->files[$scope->getFile()])) return [];
        $file = $this->files[$scope->getFile()];
        $target = null;
        if ($node->name instanceof Node\Name && $this->reflection->hasFunction($node->name,$scope)) {
            $fn = $this->reflection->getFunction($node->name,$scope);
            $choices = $this->definitions[strtolower($fn->getName())] ?? [];
            if (count($choices)===1 && isset($this->files[(string)$fn->getFileName()]) && $choices[0]['source']['file']===$this->files[(string)$fn->getFileName()]) $target=$choices[0];
        }
        $args = [];
        foreach ($node->getArgs() as $arg) {
            $arg = $arg->getAttribute(ArgumentsNormalizer::ORIGINAL_ARG_ATTRIBUTE) ?? $arg;
            $args[] = ['kind'=>$arg->unpack?'spread':($arg->name!==null?'named':'positional'),'name'=>$arg->name?->toString(),'source'=>$this->span($file,$arg->value)];
        }
        $frame = ['language'=>'php','backend'=>'phpstan-function-reflection','dispatch'=>$target!==null?'static-declaration':'unresolved','receiver'=>$target!==null?'none':'unresolved','call'=>$this->span($file,$node),'arguments'=>$args,'target'=>$target,'gaps'=>$target===null?['callee-is-not-a-direct-project-function-declaration']:[]];
        return [RuleErrorBuilder::message(json_encode($frame,JSON_THROW_ON_ERROR|JSON_UNESCAPED_SLASHES))->identifier('binding.observation')->build()];
    }
}
