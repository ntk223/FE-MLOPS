import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Scope } from './api';
import { ScopeSelect } from './ScopeSelect';
import { useScopeOptions } from './scope-options';
import styles from '../../components/ui/ui.module.css';

/**
 * Module and term filter, applied on submit. `modules` come from the unfiltered data; both lists are closed sets.
 * The term starts on the current one; `showTerm` is off for roles that only see the current term.
 */
export function ScopeFilters({
  scope,
  modules,
  onApply,
  showTerm = true,
}: {
  scope: Scope;
  modules: string[];
  onApply: (scope: Scope) => void;
  showTerm?: boolean;
}) {
  const [draft, setDraft] = useState(scope);
  const options = useScopeOptions(modules);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onApply({ module: draft.module, presentation: draft.presentation });
  };
  return (
    <form className={styles.filters} onSubmit={submit}>
      <ScopeSelect
        label="Học phần"
        value={draft.module}
        options={options.modules}
        placeholder="Tất cả"
        onChange={(module) => setDraft({ ...draft, module })}
      />
      {showTerm && (
        <ScopeSelect
          label="Đợt học"
          value={draft.presentation || options.current}
          options={options.presentations}
          placeholder="Kỳ hiện tại"
          onChange={(presentation) => setDraft({ ...draft, presentation })}
        />
      )}
      <button type="submit">Lọc</button>
    </form>
  );
}
