'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';

export type AdminOption = {
  value: string;
  label: string;
  hint?: string;
};

export function AdminSearchSelect({
  label,
  value,
  options,
  onChange,
  placeholder = 'Search',
  emptyLabel = 'None',
  allowEmpty = true,
  disabled,
}: {
  label: string;
  value: string;
  options: AdminOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  emptyLabel?: string;
  allowEmpty?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find((o) => o.value === value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 40);
    return options
      .filter((o) => [o.value, o.label, o.hint].join(' ').toLowerCase().includes(q))
      .slice(0, 40);
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className={'adm-combo' + (open ? ' is-open' : '')} ref={root}>
      <label htmlFor={id}>{label}</label>
      <button
        type="button"
        id={id}
        className="adm-combo-btn"
        aria-expanded={open}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={() => {
          setOpen((v) => !v);
          setQuery('');
        }}
      >
        <span>
          {selected ? selected.label : emptyLabel}
          {selected?.hint ? <small>{selected.hint}</small> : null}
        </span>
      </button>
      {open ? (
        <div className="adm-combo-menu" role="listbox">
          <input
            type="search"
            value={query}
            placeholder={placeholder}
            autoComplete="off"
            autoFocus
            onChange={(e) => setQuery(e.target.value)}
          />
          {allowEmpty ? (
            <button
              type="button"
              role="option"
              aria-selected={!value}
              className={!value ? 'is-on' : ''}
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
            >
              {emptyLabel}
            </button>
          ) : null}
          {filtered.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === value}
              className={o.value === value ? 'is-on' : ''}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              <strong>{o.label}</strong>
              {o.hint ? <small>{o.hint}</small> : null}
            </button>
          ))}
          {!filtered.length ? <p className="adm-combo-empty">No matches.</p> : null}
        </div>
      ) : null}
    </div>
  );
}

export function AdminSearchMulti({
  label,
  values,
  options,
  onChange,
  placeholder = 'Search',
}: {
  label: string;
  values: string[];
  options: AdminOption[];
  onChange: (values: string[]) => void;
  placeholder?: string;
}) {
  const [query, setQuery] = useState('');
  const selected = new Set(values);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? options.filter((o) => [o.value, o.label, o.hint].join(' ').toLowerCase().includes(q))
      : options;
    return list.slice(0, 50);
  }, [options, query]);

  const toggle = (id: string) => {
    onChange(selected.has(id) ? values.filter((v) => v !== id) : [...values, id]);
  };

  return (
    <div className="adm-combo adm-combo-multi">
      <p className="adm-combo-label">{label}</p>
      {values.length ? (
        <ul className="adm-combo-picked">
          {values.map((id) => {
            const o = options.find((x) => x.value === id);
            return (
              <li key={id}>
                <span>{o?.label || id}</span>
                <button type="button" aria-label={'Remove ' + (o?.label || id)} onClick={() => toggle(id)}>
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      <input
        type="search"
        value={query}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => setQuery(e.target.value)}
      />
      <ul className="adm-combo-list">
        {filtered.map((o) => (
          <li key={o.value}>
            <label className={'adm-product' + (selected.has(o.value) ? ' is-on' : '')}>
              <input type="checkbox" checked={selected.has(o.value)} onChange={() => toggle(o.value)} />
              <span className="adm-product-text">
                <strong>{o.label}</strong>
                {o.hint ? <small>{o.hint}</small> : null}
              </span>
            </label>
          </li>
        ))}
        {!filtered.length ? <li className="adm-combo-empty">No matches.</li> : null}
      </ul>
    </div>
  );
}
