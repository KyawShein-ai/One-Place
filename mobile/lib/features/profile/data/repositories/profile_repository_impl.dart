import '../../domain/entities/user_profile.dart';
import '../../domain/repositories/profile_repository.dart';
import '../datasources/profile_remote_data_source.dart';

class ProfileRepositoryImpl implements ProfileRepository {
  ProfileRepositoryImpl(this._remoteDataSource);

  final ProfileRemoteDataSource _remoteDataSource;

  @override
  Future<UserProfile> fetchProfile() async {
    final response = await _remoteDataSource.fetchProfile();
    return _mapProfile(response);
  }

  @override
  Future<UserProfile> updateProfile({
    String? fullName,
    String? phone,
    String? profileImageUrl,
  }) async {
    final response = await _remoteDataSource.updateProfile(
      fullName: fullName,
      phone: phone,
      profileImageUrl: profileImageUrl,
    );
    return _mapProfile(response);
  }

  @override
  Future<String> uploadImage(String filePath) {
    return _remoteDataSource.uploadImage(filePath);
  }

  UserProfile _mapProfile(Map<String, dynamic> response) {
    final data = response['data'] as Map<String, dynamic>;
    final nrc = data['nrcVerification'] as Map<String, dynamic>;
    final seller = data['sellerVerification'] as Map<String, dynamic>;

    return UserProfile(
      id: data['id'] as String,
      fullName: data['fullName'] as String,
      email: data['email'] as String,
      role: data['role'] as String,
      status: data['status'] as String? ?? 'ACTIVE',
      verifiedEmail: data['verifiedEmail'] as bool? ?? false,
      nrcStatus: nrc['status'] as String,
      sellerStatus: seller['status'] as String,
      phone: data['phone'] as String?,
      profileImageUrl: data['profileImageUrl'] as String?,
    );
  }
}
