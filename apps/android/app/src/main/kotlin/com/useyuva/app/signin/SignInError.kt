package com.useyuva.app.signin

sealed interface SignInError {
    data object NotAnAddress : SignInError
    data object NotSecure : SignInError
    data class Unreachable(val name: String) : SignInError
    data class NotYuva(val name: String) : SignInError
    data object AppsNotAccepted : SignInError
    data class OtherAddress(val address: String) : SignInError
    data object Denied : SignInError
    data class Refused(val detail: String) : SignInError
    data object NoBrowser : SignInError
    data object Failed : SignInError
}

class SignInException(val error: SignInError) : Exception(error::class.simpleName)
