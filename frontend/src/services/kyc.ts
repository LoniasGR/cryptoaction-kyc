import { HttpError } from "@/api/base";
import { requestWalletChallenge, submitKYCApplicationAPI } from "@/api/kyc";
import { ABI } from "@/config/contract";
import { ETHEREUM_DATA } from "@/config/vars";
import { config } from '@/config/wagmi';
import { cidCalculator } from "@/lib/cid-calculator";
import { type KYCApplicationSubmit, KYCApplicationSubmitToHash } from "@/types/kyc";
import { cryptoaction } from "@/web3/chain";
import stableStringify from "json-stable-stringify";
import { encodeFunctionData } from "viem";
import { estimateGas, getConnection, signMessage, waitForTransactionReceipt, writeContract } from 'wagmi/actions';

function requireCryptoactionChain() {
    const connection = getConnection(config);
    if (!connection.isConnected) {
        throw new Error('Connect your wallet before submitting a blockchain transaction.');
    }
    if (connection.chainId !== cryptoaction.id) {
        throw new Error(`Switch your wallet to ${cryptoaction.name} (chain ID ${cryptoaction.id}) on the Wallet page before submitting a blockchain transaction.`);
    }
}

export async function generateDigest(value: KYCApplicationSubmitToHash) {
    const encoder = new TextEncoder();
    const data = encoder.encode(stableStringify(value));
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    const hashHex = `0x${new Uint8Array(hashBuffer).toHex()}`;
    return hashHex;
}

export async function signChallenge(account: `0x${string}`, submissionId: string, digest: string) {
    requireCryptoactionChain();
    const challenge = await requestWalletChallenge(account, submissionId, digest);
    const walletSignature = await signMessage(config, { account, message: challenge.message });
    return { challenge, walletSignature };
}

export async function submitKYCApplication(value: KYCApplicationSubmit) {
    requireCryptoactionChain();
    const account = getConnection(config).address;
    if (!account || account.toLowerCase() !== value.blockchainAddress.toLowerCase()) {
        throw new Error('The application wallet must match the signing account.');
    }
    const cid = await cidCalculator(value.idFile);
    const submissionId = crypto.randomUUID();

    const applicationToHash: KYCApplicationSubmitToHash = {
        ...value,
        idFileHash: cid,
        submissionId,
    };

    const digest = await generateDigest(KYCApplicationSubmitToHash.parse(applicationToHash));
    let proof = await signChallenge(account, submissionId, digest);
    const tx = await writeContract(config, { abi: ABI, address: ETHEREUM_DATA.contractAddress, chainId: cryptoaction.id, functionName: "createKYCApplication", args: [digest as `0x${string}`], account });
    console.log('submitted application to blockchain with transaction:', tx);

    // Waiting here should not take long usually, but might take a while. 
    // It will eventually expire if the tx is not added to the block
    const receipt = await waitForTransactionReceipt(config, { chainId: cryptoaction.id, hash: tx });
    if (receipt.status !== 'success') {
        throw new Error('The blockchain application transaction failed.');
    }

    try {
        // The challenge might have expired while waiting for the transaction to be confirmed on-chain.
        if (Date.parse(proof.challenge.expires_at) <= Date.now() + 30_000) {
            proof = await signChallenge(account, submissionId, digest);
        }
        const save = () => submitKYCApplicationAPI({
            ...value,
            submissionId,
            challengeId: proof.challenge.id,
            walletSignature: proof.walletSignature,
        });
        try {
            return await save();
        } catch (error) {
            if (!(error instanceof HttpError) || error.status !== 410) {
                throw error;
            }
            proof = await signChallenge(account, submissionId, digest);
            return await save();
        }
    } catch (error) {
        throw new Error(`The on-chain application was confirmed, but saving its metadata failed. Do not resubmit on-chain; reconcile transaction ${tx} and submission ID ${submissionId} first.`, { cause: error });
    }
}

export async function decideKYCOnChain(userAddress: string, version: bigint, isAccepted: boolean, adminAddress: `0x${string}`) {
    requireCryptoactionChain();
    const tx = await writeContract(config, {
        abi: ABI,
        address: ETHEREUM_DATA.contractAddress,
        chainId: cryptoaction.id,
        functionName: "decideKYCVersion",
        args: [userAddress as `0x${string}`, version, isAccepted],
        account: adminAddress
    });
    console.log('submitted KYC decision to blockchain with transaction:', tx);
    const receipt = await waitForTransactionReceipt(config, { chainId: cryptoaction.id, hash: tx });
    if (receipt.status !== 'success') {
        throw new Error('The blockchain decision transaction failed.');
    }
    return tx;
}

export async function revokeKYCOnChain(userAddress: string, version: bigint, adminAddress: `0x${string}`) {
    requireCryptoactionChain();
    const tx = await writeContract(config, {
        abi: ABI,
        address: ETHEREUM_DATA.contractAddress,
        chainId: cryptoaction.id,
        functionName: "revokeKYCVersion",
        args: [userAddress as `0x${string}`, version],
        account: adminAddress,
    });
    const receipt = await waitForTransactionReceipt(config, { chainId: cryptoaction.id, hash: tx });
    if (receipt.status !== 'success') {
        throw new Error('The blockchain revocation transaction failed.');
    }
    return tx;
}

export async function calculateKYCActionGas(userAddress: string, version: bigint, action: 'approve' | 'reject' | 'revoke', adminAddress: `0x${string}`) {
    requireCryptoactionChain();
    const gas = await estimateGas(config, {
        data: action === 'revoke' ? encodeFunctionData({
            abi: ABI,
            functionName: "revokeKYCVersion",
            args: [userAddress as `0x${string}`, version],
        }) : encodeFunctionData({
            abi: ABI,
            functionName: "decideKYCVersion",
            args: [userAddress as `0x${string}`, version, action === 'approve'],
        }),
        to: ETHEREUM_DATA.contractAddress,
        chainId: cryptoaction.id,
        account: adminAddress
    });
    return gas;
}