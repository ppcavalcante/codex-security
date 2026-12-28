import type { BindingDiagnostic, StaticBinding } from "./bindings.js";
import type { Inventory } from "./types.js";

type StoredBinding = Omit<StaticBinding, "diagnosticContext"> & {
  diagnosticContext?: {
    projectDiagnosticCount: number;
    recordsIndex: number;
  };
};
type StoredInventory = Omit<Inventory, "callBindings"> & {
  callBindings?: StoredBinding[];
  bindingDiagnosticRecordSets?: BindingDiagnostic[][];
};

/** Repeated per-file diagnostics can exceed Node's string size when inlined. */
export function serializeInventory(inventory: Inventory): string {
  const recordSets: BindingDiagnostic[][] = [];
  const indexes = new Map<string, number>();
  const callBindings = inventory.callBindings?.map((binding) => {
    const context = binding.diagnosticContext;
    if (!context) return binding;
    const key = JSON.stringify(context.records);
    let index = indexes.get(key);
    if (index === undefined) {
      index = recordSets.length;
      indexes.set(key, index);
      recordSets.push(context.records);
    }
    return {
      ...binding,
      diagnosticContext: {
        projectDiagnosticCount: context.projectDiagnosticCount,
        recordsIndex: index,
      },
    };
  });
  return JSON.stringify(
    recordSets.length
      ? {
          ...inventory,
          callBindings,
          bindingDiagnosticRecordSets: recordSets,
        }
      : inventory,
  );
}

/** Restore the existing query shape; inventories with inline records still work. */
export function parseInventory(text: string): Inventory {
  const { bindingDiagnosticRecordSets: recordSets, ...inventory } = JSON.parse(
    text,
  ) as StoredInventory;
  if (recordSets === undefined) return inventory as Inventory;
  return {
    ...inventory,
    callBindings: inventory.callBindings?.map((binding) => {
      const context = binding.diagnosticContext;
      if (!context) return binding as StaticBinding;
      const records = recordSets[context.recordsIndex];
      if (!Array.isArray(records))
        throw new Error("Semantic inventory diagnostic record set is missing.");
      return {
        ...binding,
        diagnosticContext: {
          projectDiagnosticCount: context.projectDiagnosticCount,
          records,
        },
      };
    }),
  };
}
