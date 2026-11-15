[app]

# (str) Title of your application
title = Net Toolkit

# (str) Package name
package.name = nettoolkit

# (str) Package domain (needed for android/ios packaging)
package.domain = org.nettoolkit

# (str) Source code where the main.py lives
source.dir = .

# (list) Source files to include (let empty to include all the files)
source.include_exts = py,png,jpg,kv,atlas,json,pem

# (list) Application requirements
# comma separated e.g. requirements = sqlite3,kivy
requirements = python3,kivy,asyncssh,cryptography,pyte,pyjnius

# (str) Application versioning
version = 1.0.0

# (list) Supported orientations
orientation = portrait,landscape

# (bool) Indicate if the application should be fullscreen
fullscreen = 0

# (list) Permissions
android.permissions = INTERNET,FOREGROUND_SERVICE,WAKE_LOCK,VIBRATE

# (list) Android architectures to build for
android.archs = arm64-v8a,armeabi-v7a

# (bool) Exclude app data from Google cloud backups (security guarantee)
android.allow_backup = False

# (int) Target Android API
android.api = 34

# (int) Minimum API supported
android.minapi = 26

# (str) Android entry point
android.entrypoint = org.kivy.android.PythonActivity

# ==============================================================================
# Packaging Fallback Architecture (Chaquopy Guide)
# ==============================================================================
# If pure-Python cross-compilation encounters native OpenSSL/libffi issues during
# python-for-android wheel builds on legacy toolchains, the supported native alternative
# is Chaquopy (https://chaquo.com/chaquopy/):
#
# build.gradle:
#   plugins {
#       id 'com.android.application'
#       id 'com.chaquo.python'
#   }
#   chaquopy {
#       defaultConfig {
#           pip {
#               install "asyncssh"
#               install "cryptography"
#               install "pyte"
#           }
#       }
#   }
#
# Chaquopy provides pre-built, hardware-optimized manylinux/android wheels for
# arm64-v8a and armeabi-v7a for cryptography and OpenSSL.
# ==============================================================================
