import { ABI } from "@/config/contract";
import { ETHEREUM_DATA } from "#/config/vars";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { KYCStatus } from "@/types/kyc";
import { useConnection, useReadContract } from "wagmi";

function AdminStatistics() {
    const { address } = useConnection();
    const { data: applications, isLoading, isError, error } =
        useReadContract({ abi: ABI, address: ETHEREUM_DATA.contractAddress, functionName: 'getAllKycApplications', account: address });
    const count = (status: KYCStatus) => applications?.filter((application) => application.status === status).length;

    return (
        <div className="mx-auto grid w-full max-w-6xl grid-cols-2 gap-4 rounded-2xl bg-background px-4 py-5 sm:grid-cols-2 xl:grid-cols-4">
            {isLoading && <p>Loading statistics...</p>}
            {isError && <p>Error loading statistics: {error?.message}</p>}
            {applications && (
                <>
                    <Card className="w-full max-h-25 gap-1">
                        <CardHeader>
                            <CardTitle className="text-muted-foreground">Total Applications</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <p className="text-2xl font-bold">{applications.length}</p>
                        </CardContent>
                    </Card>
                    <Card className="w-full max-h-25 gap-1">
                        <CardHeader>
                            <CardTitle className="text-muted-foreground">Approved Applications</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <p className="text-2xl font-bold">{count(KYCStatus.APPROVED)}</p>
                        </CardContent>
                    </Card>
                    <Card className="w-full max-h-25 gap-1">
                        <CardHeader>
                            <CardTitle className="text-muted-foreground">Rejected Applications</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <p className="text-2xl font-bold">{count(KYCStatus.REJECTED)}</p>
                        </CardContent>
                    </Card>
                    <Card className="w-full max-h-25 gap-1">
                        <CardHeader>
                            <CardTitle className="text-muted-foreground">Pending Applications</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <p className="text-2xl font-bold">{count(KYCStatus.PENDING)}</p>
                        </CardContent>
                    </Card>
                    <Card className="w-full max-h-25 gap-1">
                        <CardHeader>
                            <CardTitle className="text-muted-foreground">Expired Applications</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <p className="text-2xl font-bold">{count(KYCStatus.EXPIRED)}</p>
                        </CardContent>
                    </Card>
                    <Card className="w-full max-h-25 gap-1">
                        <CardHeader>
                            <CardTitle className="text-muted-foreground">Revoked Applications</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <p className="text-2xl font-bold">{count(KYCStatus.REVOKED)}</p>
                        </CardContent>
                    </Card>
                </>
            )}
        </div>
    );
}

export default AdminStatistics;