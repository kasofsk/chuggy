import { createSlice } from "@reduxjs/toolkit";
import { createContext } from "react";
import type {
  PayloadAction,
  ThunkAction,
  UnknownAction,
} from "@reduxjs/toolkit";

import {
  agreementAnswered,
  agreementGateOpened,
  agreementGateUnread,
  agreementHeard,
  agreementHeardAnswered,
  agreementPending,
  agreementReadable,
  agreementSendable,
  agreementSent,
  agreementStandingGate,
} from "../core/agreementGate.ts";
import type { AgreementGate, AgreementRead } from "../core/agreementGate.ts";
import { apiAgree, apiAgreementStanding } from "../core/agreementRoutes.ts";
import type { ConsoleExtra } from "./storeExtra.ts";

export const agreementGate = createSlice({
  name: "agreementGate",
  initialState: agreementGateUnread,
  reducers: {
    agreementGateMoved: (_gate, action: PayloadAction<AgreementGate>) =>
      action.payload,
  },
  selectors: {
    agreementGateOf: (gate) => gate,
  },
});

const { agreementGateMoved } = agreementGate.actions;

export const { agreementGateOf } = agreementGate.selectors;

type AgreementGateThunk<T> = ThunkAction<
  T,
  { readonly agreementGate: AgreementGate },
  ConsoleExtra,
  UnknownAction
>;

export const AgreementRequiredHeard = createContext<(() => void) | undefined>(
  undefined,
);

export function agreementStandingRead(
  asked: AgreementRead,
): AgreementGateThunk<Promise<void>> {
  return async (dispatch, getState, extra) => {
    const gate = getState().agreementGate;
    if (!agreementReadable(gate, asked)) return;
    dispatch(agreementGateMoved(agreementPending(gate)));
    const read = await apiAgreementStanding(extra.ports);
    dispatch(agreementGateMoved(agreementStandingGate(read, "None")));
  };
}

export function agreementGateOpen(
  asked: boolean,
): AgreementGateThunk<Promise<void>> {
  return async (dispatch, getState) => {
    if (asked) {
      await dispatch(agreementStandingRead("First"));
      return;
    }
    dispatch(
      agreementGateMoved(agreementGateOpened(getState().agreementGate, false)),
    );
  };
}

export function agreementRequiredHeard(): AgreementGateThunk<Promise<void>> {
  return async (dispatch, getState, extra) => {
    const passed = agreementHeard(getState().agreementGate);
    if (passed === undefined) return;
    dispatch(agreementGateMoved(passed));
    const read = await apiAgreementStanding(extra.ports);
    dispatch(agreementGateMoved(agreementHeardAnswered(passed, read)));
  };
}

export function agreementSend(): AgreementGateThunk<Promise<void>> {
  return async (dispatch, getState, extra) => {
    const gate = getState().agreementGate;
    if (!agreementSendable(gate)) return;
    dispatch(agreementGateMoved(agreementPending(gate)));
    const answer = agreementAnswered(
      gate,
      await apiAgree(extra.ports, agreementSent(gate.policies)),
    );
    if (answer.follows === "Gate") {
      dispatch(agreementGateMoved(answer.gate));
      return;
    }
    const read = await apiAgreementStanding(extra.ports);
    dispatch(agreementGateMoved(agreementStandingGate(read, "Changed")));
  };
}
