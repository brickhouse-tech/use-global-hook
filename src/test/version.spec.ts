import React from 'react';
import { version as domVersion } from 'react-dom';
import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';

describe('test environment', () => {
  it('runs one React major per project', () => {
    const { result } = renderHook(() => React.useState(React.version)[0]);
    expect(domVersion).toBe(React.version);
    expect(result.current).toBe(React.version);
  });
});
