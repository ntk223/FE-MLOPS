import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Button } from '../src/components/ui/Button';
import { TextField } from '../src/components/ui/TextField';
import { Select } from '../src/components/ui/Select';
import { MemoryRouter } from 'react-router-dom';
import { AppShell } from '../src/components/layout/AppShell';

for (const role of ['advisor', 'manager', 'admin'] as const) {
  const shell = renderToStaticMarkup(
    createElement(
      MemoryRouter,
      null,
      createElement(AppShell, { role, displayName: 'Người dùng', onLogout: () => {}, children: 'Nội dung' }),
    ),
  );
  assert.doesNotMatch(shell.replace(/<[^>]*>/g, ' '), /demo|minh họa|phân công mẫu|OULAD/i);
  assert.doesNotMatch(shell, /mô phỏng|giả lập|simulated/i);
}

// A caller's layout class must not erase component styling or native behavior.
const button = renderToStaticMarkup(createElement(Button, { className: 'login-submit', type: 'submit', loading: true }, 'Đăng nhập'));
assert.match(button, /class="[^"]*buttonPrimary[^"]*login-submit/);
assert.match(button, /type="submit"/);
assert.match(button, /disabled=""/);
assert.match(button, /aria-busy="true"/);
const input = renderToStaticMarkup(
  createElement(TextField, { id: 'email', label: 'Email', className: 'custom-input', error: 'Email không hợp lệ' }),
);
assert.match(input, /class="[^"]*inputInvalid[^"]*custom-input/);
assert.match(input, /aria-describedby="email-error"/);
assert.match(input, /aria-invalid="true"/);
const select = renderToStaticMarkup(
  createElement(Select, { id: 'module', label: 'Học phần', className: 'custom-select', options: [{ value: 'GGG', label: 'GGG' }] }),
);
assert.match(select, /class="[^"]*select[^"]*custom-select/);
console.log('UI regression: custom styles preserve base controls, loading and accessible validation.');
