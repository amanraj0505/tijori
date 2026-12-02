import React from 'react';
import { fireEvent, render, screen, waitFor, act } from '@testing-library/react-native';
import { FieldRow, StrengthBar, Logo, Switch, ProgressSteps } from '../components';
import { CopyToast } from '../components/CopyToast';
import { useToast } from '../toastStore';
import { lockCaption } from '../../features/lock/LockScreen';

jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'));

describe('ui components', () => {
  it('FieldRow: masked by default, eye reveals, copy confirms with a toast', async () => {
    const onCopy = jest.fn(async () => ({ label: 'Password', seconds: 30 }));
    const onReveal = jest.fn(async () => 'hunter2');
    await render(
      <>
        <FieldRow label="Password" display="••••••••••••" sensitive onCopy={onCopy} onReveal={onReveal} />
        <CopyToast />
      </>,
    );
    expect(screen.getByText('••••••••••••')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Reveal Password'));
    await waitFor(() => expect(screen.getByText('hunter2')).toBeTruthy());
    await fireEvent.press(screen.getByLabelText('Hide Password'));
    expect(screen.queryByText('hunter2')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Copy Password'));
    expect(onCopy).toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText(/Password copied · clears in \d+s/)).toBeTruthy());
    await act(async () => useToast.getState().hide());
  });

  it('StrengthBar / ProgressSteps expose readable labels', async () => {
    await render(
      <>
        <StrengthBar score={3} caption="Strong" />
        <ProgressSteps total={4} current={3} />
      </>,
    );
    expect(screen.getByLabelText('Strength: Strong')).toBeTruthy();
    expect(screen.getByLabelText('Step 3 of 4')).toBeTruthy();
  });

  it('Switch is an accessible switch', async () => {
    const onChange = jest.fn();
    await render(<Switch value={false} onValueChange={onChange} accessibilityLabel="Fingerprint unlock" />);
    const sw = screen.getByRole('switch');
    await fireEvent.press(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('Logo renders', async () => {
    await render(<Logo size={30} />);
    expect(screen.getByLabelText('Tijori')).toBeTruthy();
  });

  it('lock captions match the spec copy', () => {
    const prefs = { autoLockSeconds: 30, passwordReauthDays: 7 };
    expect(lockCaption('screenOff', prefs)).toBe('Locked when the screen turned off');
    expect(lockCaption('background', prefs)).toBe('Locked after 30 seconds in the background');
    expect(lockCaption('reauthDays', prefs)).toBe('Your master password is needed every 7 days');
    expect(lockCaption('reboot', prefs)).toBe('Restarted — enter your master password');
  });
});
