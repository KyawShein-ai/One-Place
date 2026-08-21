class NrcOcrResult {
  const NrcOcrResult({
    required this.status,
    this.nrcNumber,
    this.extractedName,
    this.extractedNrcId,
    this.confidence,
  });

  final String status;
  final String? nrcNumber;
  final String? extractedName;
  final String? extractedNrcId;
  final double? confidence;

  factory NrcOcrResult.fromJson(Map<String, dynamic> json) {
    return NrcOcrResult(
      status: json['status']?.toString() ?? 'pending',
      nrcNumber: json['nrcNumber']?.toString(),
      extractedName: json['extractedName']?.toString(),
      extractedNrcId: json['extractedNrcId']?.toString() ?? json['nrcNumber']?.toString(),
      confidence: (json['confidence'] as num?)?.toDouble(),
    );
  }
}
