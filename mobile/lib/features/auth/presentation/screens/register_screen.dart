import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/validation/account_validators.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../../core/widgets/responsive_form_body.dart';
import '../controllers/auth_controller.dart';
import 'registration_verification_screen.dart';

class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  late final AuthController _controller;

  final _formKey = GlobalKey<FormState>();
  final _fullNameController = TextEditingController();
  final _phoneController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmPasswordController = TextEditingController();

  bool _acceptedTerms = false;
  bool _acceptedPrivacyPolicy = false;

  bool get _canSubmit =>
      _acceptedTerms && _acceptedPrivacyPolicy && !_controller.isLoading;

  @override
  void initState() {
    super.initState();
    _controller = AuthController(
      AppDependencies.createAuthRepository(),
      sessionManager: AppDependencies.sessionManager,
    );
    _controller.addListener(_onControllerUpdate);
  }

  @override
  void dispose() {
    _controller.removeListener(_onControllerUpdate);
    _controller.dispose();
    _fullNameController.dispose();
    _phoneController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    _confirmPasswordController.dispose();
    super.dispose();
  }

  void _onControllerUpdate() {
    if (!mounted) {
      return;
    }

    if (_controller.errorMessage != null) {
      AppFeedback.showError(context, _controller.errorMessage!);
      _controller.clearError();
    }

    setState(() {});
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) {
      return;
    }
    if (!_acceptedTerms || !_acceptedPrivacyPolicy) {
      AppFeedback.showInfo(
          context, 'Please accept the Terms of Service and Privacy Policy.');
      return;
    }

    final fullName = _fullNameController.text.trim();
    final phone =
        AccountValidators.normalizeMyanmarPhone(_phoneController.text);
    final email = AccountValidators.normalizeEmail(_emailController.text);
    final password = _passwordController.text.trim();

    await _controller.register(
      fullName: fullName,
      phone: phone,
      email: email,
      password: password,
      acceptedTerms: _acceptedTerms,
      acceptedPrivacyPolicy: _acceptedPrivacyPolicy,
    );

    if (!mounted || _controller.errorMessage != null) {
      return;
    }

    AppFeedback.showSuccess(context, 'Verification code sent to your email.');

    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => RegistrationVerificationScreen(email: email),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Create Account')),
      body: ResponsiveFormBody(
        child: AutofillGroup(
          child: Form(
            key: _formKey,
            autovalidateMode: AutovalidateMode.onUserInteraction,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  'Create your account',
                  style: Theme.of(context).textTheme.headlineSmall,
                ),
                const SizedBox(height: 8),
                Text(
                  'You can buy right away. Seller features stay locked until verification is completed.',
                  style: Theme.of(context).textTheme.bodyMedium,
                ),
                const SizedBox(height: 20),
                TextFormField(
                  controller: _fullNameController,
                  textInputAction: TextInputAction.next,
                  autofillHints: const [AutofillHints.name],
                  decoration: const InputDecoration(labelText: 'Full name'),
                  validator: AccountValidators.validateFullName,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _phoneController,
                  keyboardType: TextInputType.phone,
                  textInputAction: TextInputAction.next,
                  autofillHints: const [AutofillHints.telephoneNumber],
                  decoration: const InputDecoration(labelText: 'Phone number'),
                  validator: AccountValidators.validateMyanmarPhone,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _emailController,
                  keyboardType: TextInputType.emailAddress,
                  textInputAction: TextInputAction.next,
                  autofillHints: const [
                    AutofillHints.newUsername,
                    AutofillHints.email
                  ],
                  decoration: const InputDecoration(labelText: 'Email'),
                  validator: AccountValidators.validateEmail,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _passwordController,
                  obscureText: true,
                  keyboardType: TextInputType.visiblePassword,
                  textInputAction: TextInputAction.next,
                  autofillHints: const [AutofillHints.newPassword],
                  decoration: const InputDecoration(
                    labelText: 'Password',
                    helperText:
                        'Use at least 8 characters with upper, lower, number, and symbol.',
                  ),
                  validator: AccountValidators.validateStrongPassword,
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _confirmPasswordController,
                  obscureText: true,
                  keyboardType: TextInputType.visiblePassword,
                  textInputAction: TextInputAction.done,
                  autofillHints: const [AutofillHints.newPassword],
                  onFieldSubmitted: (_) => _canSubmit ? _submit() : null,
                  decoration:
                      const InputDecoration(labelText: 'Confirm password'),
                  validator: (value) {
                    if ((value ?? '').trim() !=
                        _passwordController.text.trim()) {
                      return 'Passwords do not match.';
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 16),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: _acceptedTerms,
                  onChanged: (value) =>
                      setState(() => _acceptedTerms = value ?? false),
                  title: const Text('I agree to the Terms of Service'),
                  controlAffinity: ListTileControlAffinity.leading,
                ),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: _acceptedPrivacyPolicy,
                  onChanged: (value) =>
                      setState(() => _acceptedPrivacyPolicy = value ?? false),
                  title: const Text('I agree to the Privacy Policy'),
                  controlAffinity: ListTileControlAffinity.leading,
                ),
                const SizedBox(height: 8),
                Text(
                  'We will email you a verification code before your account becomes active.',
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                const SizedBox(height: 20),
                LoadingButton(
                  isLoading: _controller.isLoading,
                  onPressed: _canSubmit ? _submit : null,
                  label: 'Create account',
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
