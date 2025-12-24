import speech_recognition as sr
import subprocess

def recognize_speech_from_mic(recognizer, microphone):
    with microphone as source:
        recognizer.adjust_for_ambient_noise(source)
        print("Скажите команду...")
        audio = recognizer.listen(source)

    try:
        command = recognizer.recognize_google(audio, language="ru-RU")
        print(f"Вы сказали: {command}")
        return command.lower()
    except sr.UnknownValueError:
        print("Не удалось распознать речь.")
        return ""
    except sr.RequestError:
        print("Ошибка сервиса распознавания речи.")
        return ""

def execute_command(command):
    if "открой браузер" in command:
        subprocess.Popen(["C:\\Program Files\\Mozilla Firefox\\firefox.exe"])  # или путь к вашему браузеру
        print("Браузер открыт.")
    elif "закрой браузер" in command:
        subprocess.call("taskkill /F /IM firefox.exe", shell=True)
        print("Браузер закрыт.")
    else:
        print("Команда не распознана или не поддерживается.")

if __name__ == "__main__":
    recognizer = sr.Recognizer()
    microphone = sr.Microphone()

    while True:
        command = recognize_speech_from_mic(recognizer, microphone)
        if command:
            execute_command(command)
