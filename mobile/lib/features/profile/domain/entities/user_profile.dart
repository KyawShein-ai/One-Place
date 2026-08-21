class UserProfile {
  const UserProfile({
    required this.id,
    required this.fullName,
    required this.email,
    required this.role,
    required this.status,
    required this.verifiedEmail,
    required this.nrcStatus,
    required this.sellerStatus,
    this.phone,
    this.profileImageUrl,
  });

  final String id;
  final String fullName;
  final String email;
  final String role;
  final String status;
  final bool verifiedEmail;
  final String nrcStatus;
  final String sellerStatus;
  final String? phone;
  final String? profileImageUrl;
}
