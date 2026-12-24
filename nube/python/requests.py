"""En el navegador no existe requests. Los pedidos los responde datos_reales.py."""


class RequestException(Exception):
    pass


class exceptions:
    RequestException = RequestException


def _sin_red(*args, **kwargs):
    raise RequestException('sin red')


get = post = _sin_red
