from datetime import date, datetime, time, timedelta

from sqlalchemy import String, cast, or_

from backend.core.models import Appointment, User, Vehicle


def search(query, text, *columns):
    for word in (text or "").split():
        query = query.where(or_(*(cast(column, String).icontains(word, autoescape=True)
                                 for column in columns)))
    return query


def appointment_filters(query, status, date_from, date_to, master_id, master_column):
    if status:
        query = query.where(Appointment.status == status)
    if date_from:
        query = query.where(Appointment.starts_at >= datetime.combine(date_from, time.min))
    if date_to and date_to < date.max:
        query = query.where(Appointment.starts_at < datetime.combine(date_to + timedelta(days=1), time.min))
    if master_id is not None:
        query = query.where(master_column == master_id)
    return query


def with_customer(query):
    return query.join(Vehicle, Vehicle.id == Appointment.vehicle_id).join(
        User, User.id == Appointment.client_user_id)


customer_columns = (Vehicle.brand, Vehicle.model, Vehicle.plate_number, User.full_name)
