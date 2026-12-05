import { EffectCallback, DependencyList, Dispatch, SetStateAction } from 'react';
import { useSyncExternalStore as useSyncExternalStoreShim } from 'use-sync-external-store/shim';
import baseActions, { InnerBaseActions, OuterBaseActions } from './actions';

export type UseEffect = (effect: EffectCallback, deps?: DependencyList) => void;
export type UseState = <S>(initialState?: S | (() => S)) => [S, Dispatch<SetStateAction<S>>];
export type UseSyncExternalStore = <S>(
  subscribe: (onStoreChange: () => void) => () => void,
  getSnapshot: () => S,
  getServerSnapshot?: () => S
) => S;
export interface ReactLib {
  useEffect: UseEffect;
  useState: UseState;
  useSyncExternalStore?: UseSyncExternalStore;
}

export type SetStateFn<T> = (newState: T, isRef?: boolean, doDigest?: boolean) => void;

export type SetRefFn<T> = (newState: T, doDigest?: boolean) => void;

export type Listener = (state?: unknown) => void;

export type UseCustomFn = (React: ReactLib) => void;

export type AssociateActionsFn = <T, A>(store: Store<T, A>, actions: A) => A;

export type Initializer<T, A> = (_: Store<T, A>) => void;

export type EqualityFn<S> = (a: S, b: S) => boolean;

export interface UseStoreProps<
  T,
  InnerA = InnerBaseActions<T>,
  OuterA = OuterBaseActions<T>,
  WorkR = undefined
> {
  React: ReactLib;
  initialState?: T;
  actions?: InnerA | InnerBaseActions<T>;
  initializer?: Initializer<T, OuterA>;
  hookWork?: () => WorkR;
}

export interface Store<T, OuterA = OuterBaseActions<T>> {
  setState: SetStateFn<T>;
  setRef: SetRefFn<T>;
  getState: () => T;
  subscribe: (listener: Listener) => () => void;
  actions: OuterA;
  state: T;
  /** @deprecated Copy of the current subscribers; writes are ignored. Use `subscribe` instead. */
  listeners: Dispatch<unknown>[];
}

export type HookWork<T = undefined> = () => T;

export interface UseGlobalOptions<T, S> {
  select?: (state: T) => S;
  isEqual?: EqualityFn<S>;
  hookWork?: HookWork<unknown>;
}

export interface UseGlobal<T, A> {
  (hookWork?: HookWork<unknown>): [T, A];
  <S = T>(options: UseGlobalOptions<T, S>): [S, A, ...unknown[]];
}

export type UseStoreFn = <
  T,
  InnerA = InnerBaseActions<T>,
  OuterA = OuterBaseActions<T>,
  WorkR = undefined
>(
  _: UseStoreProps<T, InnerA, OuterA, WorkR>
) => () => [T, OuterA, ...WorkR[]];

export function shallow<S>(a: S, b: S): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const keysA = Object.keys(a);
  if (keysA.length !== Object.keys(b).length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || !Object.is(a[key], b[key])) return false;
  }
  return true;
}

interface SelectionCache<T, S> {
  state?: T;
  select?: (state: T) => S;
  isEqual?: EqualityFn<S>;
  value?: S;
  filled: boolean;
  committed?: S;
  hasCommitted: boolean;
}

function createStore<T, OuterA>(initialState: T): Store<T, OuterA> {
  const subscribers = new Set<Listener>();
  const store = {
    state: initialState,
    get listeners() {
      return Array.from(subscribers) as Dispatch<unknown>[];
    },
    set listeners(_ignored: Dispatch<unknown>[]) {},
    getState: () => store.state,
    subscribe(listener: Listener) {
      subscribers.add(listener);
      return () => {
        subscribers.delete(listener);
      };
    },
    setState(newState: T, isRef?: boolean, doDigest: boolean = true) {
      store.state = isRef ? newState : { ...store.state, ...newState };
      if (!doDigest) return;
      subscribers.forEach((listener) => listener(store.state));
    },
    setRef(newState: T, doDigest?: boolean) {
      store.setState(newState, true, doDigest);
    },
  } as Store<T, OuterA>;
  return store;
}

function useCustom<T, A, S>(
  store: Store<T, A>,
  React: ReactLib,
  arg?: HookWork<unknown> | UseGlobalOptions<T, S>
): [T | S, A] {
  const options: UseGlobalOptions<T, S> =
    typeof arg === 'function' ? { hookWork: arg } : arg || {};
  const { select, isEqual = Object.is, hookWork } = options;
  const [cache] = React.useState<SelectionCache<T, S>>(() => ({
    filled: false,
    hasCommitted: false,
  }));

  const getSnapshot = select
    ? () => {
        const state = store.state;
        if (
          cache.filled &&
          cache.state === state &&
          cache.select === select &&
          cache.isEqual === isEqual
        ) {
          return cache.value;
        }
        const next = select(state);
        cache.state = state;
        cache.select = select;
        cache.isEqual = isEqual;
        cache.value = cache.hasCommitted && isEqual(cache.committed, next) ? cache.committed : next;
        cache.filled = true;
        return cache.value;
      }
    : store.getState;

  const useSyncExternalStore = React.useSyncExternalStore || useSyncExternalStoreShim;
  const value = useSyncExternalStore<T | S>(store.subscribe, getSnapshot, getSnapshot);
  React.useEffect(() => {
    cache.committed = value as S;
    cache.hasCommitted = true;
  });

  const workAdditions = hookWork ? hookWork() || [] : [];
  return [value, store.actions, ...(workAdditions as unknown[])] as [T | S, A];
}

function associateActions<T, InnerA, OuterA>(
  store: Store<T, OuterA>,
  actions: InnerA
): OuterA {
  const associatedActions = {} as OuterA;
  const actionsKeys = Object.keys(actions);
  const actionsKeysLength = actionsKeys.length;
  for (let i = 0; i < actionsKeysLength; i++) {
    const key = actionsKeys[i];
    if (typeof actions[key] === 'function') {
      associatedActions[key] = actions[key].bind(null, store);
    }
    if (typeof actions[key] === 'object') {
      associatedActions[key] = associateActions(store, actions[key]);
    }
  }
  return associatedActions;
}

const useStore = <
  T,
  InnerA = InnerBaseActions<T>,
  OuterA = OuterBaseActions<T>,
  WorkR = undefined
>(
  {
    React,
    initialState,
    actions = baseActions,
    initializer,
  }: UseStoreProps<T, InnerA, OuterA, WorkR> = {} as UseStoreProps<T, InnerA, OuterA, WorkR>
): UseGlobal<T, OuterA> => {
  const store = createStore<T, OuterA>(initialState);
  store.actions = associateActions(store, actions);
  if (initializer) {
    initializer(store);
  }
  return ((arg?: HookWork<unknown> | UseGlobalOptions<T, unknown>) =>
    useCustom(store, React, arg)) as UseGlobal<T, OuterA>;
};

export default useStore;
