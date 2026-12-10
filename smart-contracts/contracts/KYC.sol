// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.28;

enum KYCStatus {
    Unknown,
    Accepted,
    Rejected,
    Pending,
    Revoked,
    Expired
}

struct Application {
    uint256 version;
    bool active;
    address user;
    bytes32 digest;
    KYCStatus status;
    uint256 expirationDate;
}

// latestVersion is the one-based index of the latest application.
struct indexValue {
    uint256 latestVersion;
    Application[] applications;
}

// Struct that holds all the applicants data
// data: applications
// keys: list of all user addresses
// length: total number of applicants
struct ApplicationData {
    mapping(address => indexValue) data;
    address[] keys;
    uint256 length;
}

library Applications {
    function insert(
        ApplicationData storage self,
        address key,
        Application memory value
    ) internal returns (bool replaced) {
        uint latestVersion = self.data[key].latestVersion;
        if (latestVersion > 0) {
            // If a version already exists, append the new version.
            self.data[key].applications.push(value);
            self.data[key].latestVersion = self.data[key].applications.length;
            return true;
        } else {
            // The first version has a one-based latest index of 1.
            self.keys.push(key);
            self.data[key].latestVersion = 1;
            self.data[key].applications.push(value);
            self.length++;
            return false;
        }
    }

    function updateLatestApplication(
        ApplicationData storage self,
        address key,
        Application memory value
    ) internal {
        uint latestVersion = self.data[key].latestVersion;
        require(latestVersion > 0, "No application found");
        self.data[key].applications[latestVersion - 1] = value;
    }

    function updateApplicationVersion(
        ApplicationData storage self,
        address key,
        uint version,
        Application memory value
    ) internal {
        uint latestVersion = self.data[key].latestVersion;
        require(latestVersion > 0, "No application found");
        require(version > 0 && version <= latestVersion, "Invalid version");
        self.data[key].applications[version - 1] = value;
    }

    function getLatestApplication(
        ApplicationData storage self,
        address key
    ) internal view returns (Application memory) {
        uint latestVersion = self.data[key].latestVersion;
        require(latestVersion > 0, "No application found");
        return self.data[key].applications[latestVersion - 1];
    }
    function getActiveApplication(
        ApplicationData storage self,
        address key
    ) internal view returns (Application memory) {
        uint latestVersion = self.data[key].latestVersion;
        require(latestVersion > 0, "No application found");
        for (uint i = latestVersion; i > 0; i--) {
            if (self.data[key].applications[i - 1].active) {
                return self.data[key].applications[i - 1];
            }
        }
        revert("No active application found");
    }
}

contract KYC {
    ApplicationData public applicants;
    using Applications for ApplicationData;

    address[] public kycEvaluators;

    constructor(address[] memory _kycEvaluators) {
        kycEvaluators = _kycEvaluators;
    }

    function addKYCEvaluator(address evaluator) public {
        require(
            isKycEvaluator(msg.sender),
            "Only KYC evaluators can add evaluators"
        );
        kycEvaluators.push(evaluator);
    }

    function removeKYCEvaluator(address evaluator) public {
        require(
            isKycEvaluator(msg.sender),
            "Only KYC evaluators can remove evaluators"
        );
        for (uint256 i = 0; i < kycEvaluators.length; i++) {
            if (kycEvaluators[i] == evaluator) {
                // Replace the evaluator to be removed with the last one in the array
                kycEvaluators[i] = kycEvaluators[kycEvaluators.length - 1];
                // Remove the last element since it's now moved to the current index
                kycEvaluators.pop();
                break;
            }
        }
    }

    function isKycEvaluator(address user) public view returns (bool) {
        for (uint256 i = 0; i < kycEvaluators.length; i++) {
            if (kycEvaluators[i] == user) {
                return true;
            }
        }
        return false;
    }

    event KYCStatusChanged(address indexed user, KYCStatus status);

    function createKYCApplication(bytes32 digest) public {
        uint256 version = applicants.data[msg.sender].applications.length + 1;
        applicants.insert(
            msg.sender,
            Application(
                version,
                false,
                msg.sender,
                digest,
                KYCStatus.Pending,
                0
            )
        );
    }

    // When running decideKYC,
    // it will automatically decide the latest version of the user's KYC application
    function decideKYC(address user, bool isAccepted) public {
        require(
            applicants.data[user].applications.length != 0,
            "KYC application does not exist for this user"
        );
        decideKYCVersion(user, applicants.data[user].latestVersion, isAccepted);
    }

    function decideKYCVersion(
        address user,
        uint256 version,
        bool isAccepted
    ) public {
        require(
            isKycEvaluator(msg.sender),
            "Only KYC evaluators can evaluate KYC"
        );
        require(
            version <= applicants.data[user].applications.length,
            "KYC application does not exist for this user"
        );
        Application storage application = applicants.data[user].applications[
            version - 1
        ];

        require(
            application.status == KYCStatus.Pending,
            "KYC application is not pending"
        );
        application.status = isAccepted
            ? KYCStatus.Accepted
            : KYCStatus.Rejected;

        if (isAccepted) {
            application.active = true;
            application.expirationDate = block.timestamp + 365 days;
        }
        applicants.updateApplicationVersion(user, version, application);
        emit KYCStatusChanged(user, application.status);
    }

    function haveApplied() public view returns (bool) {
        return applicants.data[msg.sender].applications.length != 0;
    }

    function _isExpired(
        Application memory application
    ) private view returns (bool) {
        if (
            application.expirationDate != 0 &&
            application.expirationDate < block.timestamp
        ) {
            return true;
        }
        return false;
    }

    function revokeKYC(address user) public {
        require(
            applicants.data[user].applications.length != 0,
            "KYC application does not exist for this user"
        );
        revokeKYCVersion(user, applicants.data[user].latestVersion);
    }

    function revokeKYCVersion(address user, uint256 version) public {
        require(
            isKycEvaluator(msg.sender),
            "Only KYC evaluators can revoke KYC"
        );
        require(
            version <= applicants.data[user].applications.length,
            "KYC application does not exist for this user"
        );
        Application storage application = applicants.data[user].applications[
            version - 1
        ];
        require(application.active, "KYC application is not active");
        application.status = KYCStatus.Revoked;
        application.active = false;
        if (application.expirationDate > 0) {
            application.expirationDate = 0;
        }
        applicants.updateApplicationVersion(user, version, application);
        emit KYCStatusChanged(user, KYCStatus.Revoked);
    }

    function getLatestKYCApplication(
        address user
    ) public view returns (Application memory) {
        require(
            isKycEvaluator(msg.sender) || msg.sender == user,
            "Only KYC evaluators or the user can see the latest KYC application"
        );
        require(
            applicants.data[user].applications.length != 0,
            "KYC application does not exist for this user"
        );
        Application memory application = applicants.getLatestApplication(user);
        if (_isExpired(application)) {
            application.status = KYCStatus.Expired;
            application.active = false;
        }
        return application;
    }

    function getUserApplications(
        address user
    ) public view returns (Application[] memory) {
        require(
            isKycEvaluator(msg.sender) || msg.sender == user,
            "Only KYC evaluators or the user can see the KYC application"
        );
        require(
            applicants.data[user].applications.length != 0,
            "KYC application does not exist for this user"
        );

        Application[] memory applications = applicants.data[user].applications;
        for (uint256 i = 0; i < applications.length; i++) {
            if (_isExpired(applications[i])) {
                applications[i].status = KYCStatus.Expired;
                applications[i].active = false;
            }
        }
        return applications;
    }

    function getKYCStatus(address user) public view returns (KYCStatus) {
        require(
            isKycEvaluator(msg.sender) || msg.sender == user,
            "Only KYC evaluators or the user can see the KYC status"
        );
        require(
            applicants.data[user].applications.length != 0,
            "KYC application does not exist for this user"
        );
        Application memory application = applicants.getLatestApplication(user);
        if (_isExpired(application)) {
            application.status = KYCStatus.Expired;
        }
        return application.status;
    }

    function getAllKycByStatus(
        KYCStatus status
    ) public view returns (address[] memory) {
        require(
            isKycEvaluator(msg.sender),
            "Only KYC evaluators can see KYC applications"
        );
        uint256 count = 0;
        for (uint256 i = 0; i < applicants.keys.length; i++) {
            address user = applicants.keys[i];
            Application memory application = applicants.getLatestApplication(
                user
            );
            if (_isExpired(application)) {
                application.status = KYCStatus.Expired;
            }
            if (application.status == status) {
                count++;
            }
        }

        // We need to know the count of users with the specified KYC
        // status to initialize the array correctly
        address[] memory users = new address[](count);
        uint256 index = 0;
        for (uint256 i = 0; i < applicants.keys.length; i++) {
            address user = applicants.keys[i];
            Application memory application = applicants.getLatestApplication(
                user
            );
            if (_isExpired(application)) {
                application.status = KYCStatus.Expired;
            }
            if (application.status == status) {
                users[index++] = user;
            }
        }
        return users;
    }

    function getAllKycApplications()
        public
        view
        returns (Application[] memory)
    {
        require(
            isKycEvaluator(msg.sender),
            "Only KYC evaluators can see all KYC applications"
        );
        uint256 count = 0;
        for (uint256 i = 0; i < applicants.keys.length; i++) {
            count += applicants.data[applicants.keys[i]].applications.length;
        }
        Application[] memory allApplicants = new Application[](count);
        uint256 index = 0;
        for (uint256 i = 0; i < applicants.keys.length; i++) {
            Application[] storage applications = applicants
                .data[applicants.keys[i]]
                .applications;
            for (uint256 j = 0; j < applications.length; j++) {
                Application memory application = applications[j];
                if (_isExpired(application)) {
                    application.status = KYCStatus.Expired;
                    application.active = false;
                }
                allApplicants[index++] = application;
            }
        }
        return allApplicants;
    }
}
