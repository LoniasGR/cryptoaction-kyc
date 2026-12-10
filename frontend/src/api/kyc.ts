import type { KYCApplication, KYCApplicationHistoryItem, KYCApplicationSubmit, KYCStatistics } from "@/types/kyc";
import api from "./base";

export async function requestWalletChallenge(walletAddress: string, submissionId: string, digest: string) {
  const response = await api.post<{ id: string; message: string; expires_at: string }>("/kyc/wallet-challenge", {
    wallet_address: walletAddress,
    submission_id: submissionId,
    digest,
  });
  return response.data;
}

export async function submitKYCApplicationAPI(value: KYCApplicationSubmit & {
  submissionId: string;
  challengeId: string;
  walletSignature: string;
}) {
  const response = await api.post<KYCApplication>(
    "/kyc",
    value,
    { headers: { "Content-Type": "multipart/form-data" } }
  );
  return response.data;
}

export async function fetchKYCApplications() {
  const response = await api.get<KYCApplication[]>(`/kyc`);
  return response.data;
}

export async function fetchKYCApplicationByBlockchainId(id: string) {
  const response = await api.get<KYCApplication>(`/kyc/${id}`);
  return response.data;
}

export async function fetchMyApplication(blockchainAddress: string) {
  const response = await api.get<KYCApplication>(`/kyc/me`, {
    params: { blockchain_address: blockchainAddress },
  });
  return response.data;
}

export async function fetchMyApplicationHistory() {
  const response = await api.get<KYCApplicationHistoryItem[]>("/kyc/me/applications");
  return response.data;
}

export async function decideKYC(id: string, decision: 'approve' | 'reject') {
  const response = await api.put<KYCApplication>(`/kyc/${id}/${decision}`);
  return response.data;
}

export async function getKYCStatistics() {
  const response = await api.get<KYCStatistics>(`/kyc/statistics`);
  return response.data as KYCStatistics;
}