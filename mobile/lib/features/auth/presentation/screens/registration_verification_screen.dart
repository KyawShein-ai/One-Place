import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/validation/account_validators.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../../core/widgets/responsive_form_body.dart';
import '../controllers/auth_controller.dart';

class RegistrationVerificationScreen extends StatefulWidget {
  const RegistrationVerificationScreen({super.key, required this.email});

  final String email;

  @override
  State<RegistrationVerificationScreen> createState() =>
      _RegistrationVerificationScreenState();
}

class _RegistrationVerificationScreenState
    extends State<RegistrationVerificationScreen> {
  static const int _resendSeconds = 60;

  late final AuthController _controller;
  final _formKey = GlobalKey<FormState>();
  final _otpController = TextEditingController();
  Timer? _timer;
  int _secondsRemaining = _resendSeconds;

  @override
  void initState() {
    super.initState();
    _controller = AuthController(
      AppDependencies.createAuthRepository(),
      sessionManager: AppDependencies.sessionManager,
    );
    _controller.addListener(_onControllerUpdate);
    _startCountdown();
  }

  @override
  void dispose() {
    _timer?.cancel();
    _controller.removeListener(_onControllerUpdate);
    _controller.dispose();
    _otpController.dispose();
    super.dispose();
  }

  void _onControllerUpdate() {
    if (!mounted) {
      return;
    }

    setState(() {});

    if (_controller.errorMessage != null) {
      AppFeedback.showError(context, _controller.errorMessage!);
      _controller.clearError();
    }
  }

  void _startCountdown() {
    _timer?.cancel();
    setState(() => _secondsRemaining = _resendSeconds);
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }
      if (_secondsRemaining <= 1) {
        timer.cancel();
        setState(() => _secondsRemaining = 0);
        return;
      }
      setState(() => _secondsRemaining -= 1);
    });
  }

  Future<void> _verifyOtp() async {
    if (!_formKey.currentState!.validate()) {
      return;
    }

    await _controller.verifyRegistrationOtp(
      email: AccountValidators.normalizeEmail(widget.email),
      otp: _otpController.text.trim(),
    );

    if (!mounted || _controller.errorMessage != null) {
      return;
    }

    AppFeedback.showSuccess(
        context, 'Account created successfully. Please log in.');
    Navigator.of(context).popUntil((route) => route.isFirst);
  }

  Future<void> _resendOtp() async {
    await _controller.resendRegistrationOtp(
        email: AccountValidators.normalizeEmail(widget.email));
    if (!mounted || _controller.errorMessage != null) {
      return;
    }

    AppFeedback.showSuccess(context, 'A new registration code has been sent.');
    _startCountdown();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Verify Your Email')),
      body: ResponsiveFormBody(
        child: Form(
          key: _formKey,
          autovalidateMode: AutovalidateMode.onUserInteraction,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Verify your email',
                style: Theme.of(context).textTheme.headlineSmall,
              ),
              const SizedBox(height: 8),
              Text(
                'Enter the 6-digit code sent to ${widget.email}.',
                style: Theme.of(context).textTheme.bodyMedium,
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _otpController,
                keyboardType: TextInputType.number,
                textInputAction: TextInputAction.done,
                onFieldSubmitted: (_) => _verifyOtp(),
                maxLength: 6,
                decoration:
                    const InputDecoration(labelText: 'Verification code'),
                validator: (value) {
                  final trimmed = value?.trim() ?? '';
                  if (!RegExp(r'^\d{6}$').hasMatch(trimmed)) {
                    return 'Enter a valid 6-digit code.';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 20),
              LoadingButton(
                isLoading: _controller.isLoading,
                onPressed: _verifyOtp,
                label: 'Verify and create account',
              ),
              const SizedBox(height: 12),
              TextButton(
                onPressed: _secondsRemaining == 0 && !_controller.isLoading
                    ? _resendOtp
                    : null,
                child: Text(
                  _secondsRemaining == 0
                      ? 'Resend code'
                      : 'Resend code in ${_secondsRemaining}s',
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
