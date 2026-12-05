import React from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { describe, it, expect, afterEach } from 'vitest';
import { act, render, renderHook, cleanup } from '@testing-library/react';

import useGlobalHook, { Store, shallow } from '..';

const h = React.createElement;
const reactMajor = Number(React.version.split('.')[0]);

interface Counter {
  v: number;
}

interface Pair {
  a: number;
  b: number;
}

function makeStore<T>(initialState: T, react: typeof React = React) {
  let store: Store<T>;
  const useGlobal = useGlobalHook<T>({
    React: react,
    initialState,
    initializer: (s) => {
      store = s;
    },
  });
  return { useGlobal, store: store! };
}

afterEach(() => cleanup());

describe('concurrent rendering', () => {
  it('a write that lands mid-render does not tear a transition commit', async () => {
    const { useGlobal, store } = makeStore<Counter>({ v: 1 });
    let wrote = false;
    const Item = ({ id }: { id: number }) => {
      const [state] = useGlobal();
      if (id === 1 && !wrote) {
        wrote = true;
        store.setState({ v: 2 }, false, false);
      }
      return h('i', null, String(state.v));
    };
    const commits: string[] = [];
    const App = () => {
      const ref = React.useRef<HTMLDivElement>(null);
      React.useLayoutEffect(() => {
        commits.push(ref.current!.textContent!);
      });
      return h('div', { ref }, [0, 1, 2].map((id) => h(Item, { key: id, id })));
    };

    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => {
      React.startTransition(() => root.render(h(App)));
    });

    expect(commits[0]).toBe('222');
    expect(container.textContent).toBe('222');
    act(() => root.unmount());
  });

  it('delivers a write made between render and subscription', () => {
    const { useGlobal, store } = makeStore<Counter>({ v: 1 });
    const Reader = () => h('span', null, String(useGlobal()[0].v));
    const Writer = () => {
      React.useLayoutEffect(() => {
        store.setState({ v: 2 });
      }, []);
      return null;
    };
    const { container } = render(h('div', null, h(Reader), h(Writer)));
    expect(container.textContent).toBe('2');
  });
});

describe('dispatch while subscribers change', () => {
  it('calls the listener after one that unsubscribes an earlier listener', () => {
    const { store } = makeStore<Counter>({ v: 1 });
    const calls: string[] = [];
    const offFirst = store.subscribe(() => calls.push('first'));
    store.subscribe(() => {
      calls.push('second');
      offFirst();
    });
    store.subscribe(() => calls.push('third'));

    store.setState({ v: 2 });
    store.setState({ v: 3 });

    expect(calls).toEqual(['first', 'second', 'third', 'second', 'third']);
  });

  it('does not call a listener unsubscribed earlier in the same dispatch', () => {
    const { store } = makeStore<Counter>({ v: 1 });
    const calls: string[] = [];
    let offSecond = () => {};
    store.subscribe(() => {
      calls.push('first');
      offSecond();
    });
    offSecond = store.subscribe(() => calls.push('second'));

    store.setState({ v: 2 });

    expect(calls).toEqual(['first']);
  });

  it.runIf(reactMajor === 18)(
    'a component unmounted mid-dispatch does not starve later subscribers (legacy root)',
    () => {
      const g = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
      const prevActEnv = g.IS_REACT_ACT_ENVIRONMENT;
      const { useGlobal, store } = makeStore<{ show: boolean; v: number }>({
        show: true,
        v: 1,
      });
      const Child = () => h('b', null, String(useGlobal()[0].v));
      const Parent = () => {
        const [state] = useGlobal();
        return state.show ? h(Child) : null;
      };
      const Later = () => h('u', null, String(useGlobal()[0].v));

      const first = render(h(Parent), { legacyRoot: true });
      const later = render(h(Later), { legacyRoot: true });
      const last = render(h(Later), { legacyRoot: true });
      expect(last.container.textContent).toBe('1');

      g.IS_REACT_ACT_ENVIRONMENT = false;
      try {
        store.setState({ show: false, v: 2 });
      } finally {
        g.IS_REACT_ACT_ENVIRONMENT = prevActEnv;
      }

      expect(first.container.textContent).toBe('');
      expect(later.container.textContent).toBe('2');
      expect(last.container.textContent).toBe('2');
    }
  );
});

describe('selectors', () => {
  function renderCounted<S>(
    useSlice: () => S
  ): { renders: () => number; value: () => S } {
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useSlice();
    });
    return { renders: () => renders, value: () => result.current };
  }

  it('re-renders only the components whose slice changed', () => {
    const { useGlobal } = makeStore<Pair>({ a: 1, b: 1 });
    const onA = renderCounted(() => useGlobal({ select: (s: Pair) => s.a }));
    const onB = renderCounted(() => useGlobal({ select: (s: Pair) => s.b }));
    const whole = renderCounted(() => useGlobal());

    act(() => {
      whole.value()[1].setState({ a: 2 } as Pair);
    });

    expect(onA.value()[0]).toBe(2);
    expect(onA.renders()).toBe(2);
    expect(onB.value()[0]).toBe(1);
    expect(onB.renders()).toBe(1);
    expect(whole.renders()).toBe(2);
  });

  it('uses isEqual to keep an object slice stable', () => {
    const { useGlobal, store } = makeStore<Pair & { c: number }>({ a: 1, b: 1, c: 1 });
    type S = Pair & { c: number };
    const select = (s: S) => ({ a: s.a, b: s.b });
    const withShallow = renderCounted(() => useGlobal({ select, isEqual: shallow }));
    const withoutEq = renderCounted(() => useGlobal({ select }));
    const before = withShallow.value()[0];

    act(() => store.setState({ c: 2 } as S));

    expect(withShallow.renders()).toBe(1);
    expect(withShallow.value()[0]).toBe(before);
    expect(withoutEq.renders()).toBe(2);

    act(() => store.setState({ a: 5 } as S));

    expect(withShallow.renders()).toBe(2);
    expect(withShallow.value()[0]).toEqual({ a: 5, b: 1 });
  });

  it('works with an inline selector and still returns actions and hookWork', () => {
    const { useGlobal } = makeStore<Pair>({ a: 1, b: 1 });
    const { result } = renderHook(() =>
      useGlobal({ select: (s: Pair) => s.a * 10, hookWork: () => ['extra'] })
    );
    expect(result.current[0]).toBe(10);
    expect(result.current[2]).toBe('extra');

    act(() => result.current[1].setState({ a: 3 } as Pair));

    expect(result.current[0]).toBe(30);
  });
});

describe('StrictMode', () => {
  it('delivers updates after the double mount and leaves no subscriptions behind', () => {
    const { useGlobal, store } = makeStore<Counter>({ v: 1 });
    const { result, unmount } = renderHook(() => useGlobal(), {
      wrapper: React.StrictMode,
    });

    act(() => result.current[1].setState({ v: 2 }));
    expect(result.current[0].v).toBe(2);
    expect(store.listeners.length).toBe(1);

    unmount();
    expect(store.listeners.length).toBe(0);
  });
});

describe('server rendering', () => {
  it('renders the current store state with renderToString', () => {
    const { useGlobal, store } = makeStore<Counter>({ v: 1 });
    store.setState({ v: 7 });
    const App = () => h('p', null, String(useGlobal({ select: (s: Counter) => s.v })[0]));
    expect(renderToString(h(App))).toBe('<p>7</p>');
  });
});

describe('injected React without useSyncExternalStore', () => {
  it('takes the shim import branch and still subscribes (React 17 itself is checked outside vitest)', () => {
    const legacyReact = { ...React, useSyncExternalStore: undefined } as unknown as typeof React;
    const { useGlobal } = makeStore<Counter>({ v: 1 }, legacyReact);
    const { result } = renderHook(() => useGlobal());

    act(() => result.current[1].setState({ v: 2 }));

    expect(result.current[0].v).toBe(2);
  });
});

describe('store API', () => {
  it('passes the new state to subscribers and ignores writes to listeners, as 1.x did', () => {
    const { store } = makeStore<Counter>({ v: 1 });
    const seen: unknown[] = [];
    store.subscribe((s) => seen.push(s));
    store.listeners = [];
    store.setState({ v: 2 });
    expect(seen).toEqual([{ v: 2 }]);
  });

  it('exposes getState and subscribe', () => {
    const { store } = makeStore<Counter>({ v: 1 });
    const seen: number[] = [];
    const off = store.subscribe(() => seen.push(store.getState().v));
    store.setState({ v: 2 });
    off();
    store.setState({ v: 3 });
    expect(seen).toEqual([2]);
    expect(store.getState()).toEqual({ v: 3 });
  });
});
