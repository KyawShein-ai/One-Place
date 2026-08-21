class AuthUser {
  const AuthUser({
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

  /// Display-field copy only. Identity, email, role, and status stay unchanged.
  AuthUser copyWithDisplayFields({
    required String fullName,
    String? phone,
    String? profileImageUrl,
  }) {
    return AuthUser(
      id: id,
      fullName: fullName,
      email: email,
      role: role,
      status: status,
      verifiedEmail: verifiedEmail,
      nrcStatus: nrcStatus,
      sellerStatus: sellerStatus,
      phone: phone,
      profileImageUrl: profileImageUrl,
    );
  }
}
