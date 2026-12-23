// Compiler experiment for direct project functions; it never runs target code.
package main

import (
	"encoding/json"
	"fmt"
	"go/ast"
	"go/parser"
	"go/token"
	"go/types"
	"os"
	"path/filepath"
	"strings"
)

type Input struct {
	Root   string
	Files  []string
	Module string
}
type Span struct {
	File  string `json:"file"`
	Start int    `json:"start"`
	End   int    `json:"end"`
}
type Parameter struct {
	Name   string `json:"name"`
	Kind   string `json:"kind"`
	Source Span   `json:"source"`
}
type Target struct {
	Name       string      `json:"name"`
	Source     Span        `json:"source"`
	Parameters []Parameter `json:"parameters"`
}
type Argument struct {
	Kind   string `json:"kind"`
	Source Span   `json:"source"`
}
type Frame struct {
	Language  string     `json:"language"`
	Backend   string     `json:"backend"`
	Dispatch  string     `json:"dispatch"`
	Receiver  string     `json:"receiver"`
	Call      Span       `json:"call"`
	Arguments []Argument `json:"arguments"`
	Target    *Target    `json:"target"`
	Gaps      []string   `json:"gaps"`
}
type Package struct {
	Files   []*ast.File
	Info    *types.Info
	Checked *types.Package
	Busy    bool
}
type Loader struct {
	Input    Input
	Set      *token.FileSet
	Packages map[string]*Package
	Targets  map[*types.Func]*Target
}

func (l *Loader) span(node ast.Node) Span {
	a, b := l.Set.Position(node.Pos()), l.Set.Position(node.End())
	file, err := filepath.Rel(l.Input.Root, a.Filename)
	if err != nil {
		panic(err)
	}
	return Span{filepath.ToSlash(file), a.Offset, b.Offset}
}
func (l *Loader) Import(name string) (*types.Package, error) {
	p, ok := l.Packages[name]
	if !ok {
		return nil, fmt.Errorf("import outside fixture source: %s", name)
	}
	if p.Checked != nil {
		return p.Checked, nil
	}
	if p.Busy {
		return nil, fmt.Errorf("import cycle: %s", name)
	}
	p.Busy = true
	info := &types.Info{Defs: map[*ast.Ident]types.Object{}, Uses: map[*ast.Ident]types.Object{}, Selections: map[*ast.SelectorExpr]*types.Selection{}, Types: map[ast.Expr]types.TypeAndValue{}}
	config := types.Config{Importer: l}
	checked, err := config.Check(name, l.Set, p.Files, info)
	if err != nil {
		return nil, err
	}
	p.Info = info
	p.Checked = checked
	for _, file := range p.Files {
		for _, decl := range file.Decls {
			fn, ok := decl.(*ast.FuncDecl)
			if !ok || fn.Body == nil || fn.Recv != nil {
				continue
			}
			obj, ok := info.Defs[fn.Name].(*types.Func)
			if !ok {
				continue
			}
			params := []Parameter{}
			for _, field := range fn.Type.Params.List {
				kind := "positional"
				if _, ok := field.Type.(*ast.Ellipsis); ok {
					kind = "variadic"
				}
				if len(field.Names) == 0 {
					if kind == "positional" {
						kind = "unnamed"
					}
					params = append(params, Parameter{"", kind, l.span(field)})
				}
				for _, name := range field.Names {
					params = append(params, Parameter{name.Name, kind, l.span(name)})
				}
			}
			l.Targets[obj] = &Target{obj.FullName(), l.span(fn), params}
		}
	}
	return checked, nil
}
func main() {
	var in Input
	if err := json.NewDecoder(os.Stdin).Decode(&in); err != nil {
		panic(err)
	}
	l := &Loader{Input: in, Set: token.NewFileSet(), Packages: map[string]*Package{}, Targets: map[*types.Func]*Target{}}
	for _, file := range in.Files {
		if !strings.HasSuffix(file, ".go") {
			continue
		}
		node, err := parser.ParseFile(l.Set, filepath.Join(in.Root, file), nil, parser.AllErrors)
		if err != nil {
			panic(err)
		}
		dir := filepath.ToSlash(filepath.Dir(file))
		name := strings.TrimSuffix(in.Module, "/")
		if dir != "." {
			name += "/" + dir
		}
		if l.Packages[name] == nil {
			l.Packages[name] = &Package{}
		}
		l.Packages[name].Files = append(l.Packages[name].Files, node)
	}
	for name := range l.Packages {
		if _, err := l.Import(name); err != nil {
			panic(err)
		}
	}
	encoder := json.NewEncoder(os.Stdout)
	for _, pkg := range l.Packages {
		for _, file := range pkg.Files {
			ast.Inspect(file, func(node ast.Node) bool {
				call, ok := node.(*ast.CallExpr)
				if !ok {
					return true
				}
				var obj types.Object
				switch fn := call.Fun.(type) {
				case *ast.Ident:
					obj = pkg.Info.Uses[fn]
				case *ast.SelectorExpr:
					obj = pkg.Info.Uses[fn.Sel]
				}
				var target *Target
				if fn, ok := obj.(*types.Func); ok {
					target = l.Targets[fn]
				}
				gaps := []string{}
				if target == nil {
					gaps = append(gaps, "callee-is-not-a-direct-project-function-declaration")
				}
				args := []Argument{}
				for index, arg := range call.Args {
					kind := "positional"
					if call.Ellipsis.IsValid() && index == len(call.Args)-1 {
						kind = "spread"
					}
					args = append(args, Argument{kind, l.span(arg)})
				}
				dispatch, receiver := "unresolved", "unresolved"
				if target != nil {
					dispatch = "static-declaration"
					receiver = "none"
				}
				if err := encoder.Encode(Frame{"go", "go-types-symbol", dispatch, receiver, l.span(call), args, target, gaps}); err != nil {
					panic(err)
				}
				return true
			})
		}
	}
}
