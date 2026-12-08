import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import CopyableText from '../CopyableText';

describe('CopyableText', () => {
  beforeEach(() => {
    Object.assign(navigator, {
      clipboard: { writeText: jest.fn().mockResolvedValue(undefined) },
    });
  });

  it('renders the value', () => {
    render(<CopyableText value="123456" />);
    expect(screen.getByText('123456')).toBeInTheDocument();
  });

  it('copies to clipboard and shows a check icon on click', async () => {
    const { container } = render(<CopyableText value="123456" />);
    fireEvent.click(screen.getByText('123456'));
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('123456');
    await waitFor(() => {
      expect(container.querySelector('.lucide-check')).toBeInTheDocument();
    });
  });

  it('renders nothing when value is empty', () => {
    const { container } = render(<CopyableText value="" />);
    expect(container).toBeEmptyDOMElement();
  });
});
