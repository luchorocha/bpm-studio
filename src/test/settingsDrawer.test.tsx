import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import {
  SettingsButton,
  SettingsDrawer,
  SettingsSection,
} from '../shared/components/SettingsDrawer';

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button">Outside</button>
      <SettingsButton label="Open settings" onClick={() => setOpen(true)} />
      <SettingsDrawer open={open} onClose={() => setOpen(false)} title="Test Settings">
        <SettingsSection title="Section A">
          <button type="button">Inner action</button>
        </SettingsSection>
      </SettingsDrawer>
    </>
  );
}

describe('SettingsDrawer', () => {
  it('renders nothing until opened and moves focus into the dialog', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const trigger = screen.getByRole('button', { name: /open settings/i });
    await user.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Test Settings' });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Section A' })).toBeInTheDocument();
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('closes on Escape and restores focus to the trigger', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    const trigger = screen.getByRole('button', { name: /open settings/i });
    await user.click(trigger);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('closes from the close button and from backdrop clicks', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness />);

    await user.click(screen.getByRole('button', { name: /open settings/i }));
    await user.click(screen.getByRole('button', { name: /close settings/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /open settings/i }));
    const backdrop = container.ownerDocument.querySelector('.settings-backdrop');
    expect(backdrop).not.toBeNull();
    fireEvent.pointerDown(backdrop!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('wraps keyboard focus between the first and last focusable controls', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('button', { name: /open settings/i }));

    const closeButton = screen.getByRole('button', { name: /close settings/i });
    const innerButton = screen.getByRole('button', { name: /inner action/i });

    innerButton.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(closeButton).toHaveFocus();

    closeButton.focus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(innerButton).toHaveFocus();
  });
});
