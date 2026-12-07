import re
from datetime import datetime
from functools import lru_cache
from json import load
from urllib.request import urlopen
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import or_, select, update
from sqlalchemy.orm import Session

from backend.api.appointments import ACTIVE
from backend.api.auth import require_roles
from backend.core.database import get_db
from backend.core.models import Appointment, Role, User, Vehicle

router = APIRouter(prefix="/vehicles", tags=["vehicles"])

VIN_ALLOWED = set("ABCDEFGHJKLMNPRSTUVWXYZ0123456789")


def check_vin(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    if len(value) != 17 or not set(value) <= VIN_ALLOWED or value.isdigit():
        raise ValueError("VIN: 17 символов, все буквы в верхнем регистре, без I, O и Q")
    return value


def check_plate(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    if not re.fullmatch(r"[АВЕКМНОРСТУХ][0-9]{3}[АВЕКМНОРСТУХ]{2}[0-9]{2,3}", value):
        raise ValueError("Госномер: А123ВС77 или А123ВС777, только допустимые кириллические буквы")
    return value


def check_year(value: Optional[int]) -> Optional[int]:
    if value is not None and not 1900 <= value <= datetime.now().year:
        raise ValueError("Год выпуска должен быть от 1900 до текущего года")
    return value


class VehicleIn(BaseModel):
    vin: Optional[str] = None
    plate_number: Optional[str] = Field(default=None, max_length=20)
    brand: str = Field(min_length=1, max_length=200)
    model: str = Field(min_length=1, max_length=200)
    production_year: Optional[int] = Field(default=None, ge=1900)
    client_user_id: Optional[int] = None  # только для админа: чья это машина

    _vin = field_validator("vin")(check_vin)
    _plate = field_validator("plate_number")(check_plate)
    _year = field_validator("production_year")(check_year)


class VehicleUpdate(BaseModel):
    vin: Optional[str] = None
    plate_number: Optional[str] = Field(default=None, max_length=20)
    brand: Optional[str] = Field(default=None, min_length=1, max_length=200)
    model: Optional[str] = Field(default=None, min_length=1, max_length=200)
    production_year: Optional[int] = Field(default=None, ge=1900)

    _vin = field_validator("vin")(check_vin)
    _plate = field_validator("plate_number")(check_plate)
    _year = field_validator("production_year")(check_year)


class VehicleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    client_user_id: int
    vin: Optional[str]
    plate_number: Optional[str]
    brand: str
    model: str
    production_year: Optional[int]
    archived_at: Optional[datetime] = None


def is_admin(user: User, db: Session) -> bool:
    return db.get(Role, user.role_id).code == "admin"


def get_accessible(db: Session, vehicle_id: int, user: User, *, lock: bool = False) -> Vehicle:
    """Своя машина (или любая, если админ). Чужую не раскрываем: отвечаем 404."""
    vehicle = db.get(Vehicle, vehicle_id, with_for_update=lock)
    if vehicle is None or (vehicle.client_user_id != user.id and not is_admin(user, db)):
        raise HTTPException(status_code=404, detail="Автомобиль не найден")
    return vehicle


def ensure_vin_free(db: Session, vin: Optional[str], exclude_id: Optional[int] = None):
    if vin is None:
        return
    found = db.scalar(select(Vehicle).where(Vehicle.vin == vin))
    if found is not None and found.id != exclude_id:
        raise HTTPException(status_code=409, detail="Автомобиль с таким VIN уже есть")


@router.get("/years", response_model=List[int])
def vehicle_years(user: User = Depends(require_roles("client", "admin")),
                  db: Session = Depends(get_db)):
    query = select(Vehicle.production_year).where(
        Vehicle.archived_at.is_(None), Vehicle.production_year.is_not(None)
    )
    if not is_admin(user, db):
        query = query.where(Vehicle.client_user_id == user.id)
    return db.scalars(query.distinct().order_by(Vehicle.production_year.desc())).all()


def catalog_rows(path: str):
    url = f"https://vpic.nhtsa.dot.gov/api/vehicles/{path}?format=json"
    try:
        with urlopen(url, timeout=10) as response:
            return load(response)["Results"]
    except (OSError, ValueError, KeyError) as exc:
        raise HTTPException(503, "Справочник недоступен. Попробуйте ещё раз.") from exc


@lru_cache(maxsize=1)
def catalog_makes():
    rows = catalog_rows("GetMakesForVehicleType/car")
    return sorted(
        ({"id": row["MakeId"], "name": row["MakeName"]} for row in rows),
        key=lambda row: row["name"].casefold(),
    )


@router.get("/catalog/makes", dependencies=[Depends(require_roles("client", "admin"))])
def search_makes(q: str = Query("", max_length=100), selected_id: Optional[int] = None):
    query = q.strip().casefold()
    return [row for row in catalog_makes() if query in row["name"].casefold() or row["id"] == selected_id]


@lru_cache(maxsize=64)
def catalog_models(make_id: int):
    rows = catalog_rows(f"GetModelsForMakeId/{make_id}")
    return sorted({row["Model_Name"] for row in rows if row.get("Model_Name")}, key=str.casefold)


@router.get("/catalog/makes/{make_id}/models", response_model=List[str],
            dependencies=[Depends(require_roles("client", "admin"))])
def list_models(make_id: int):
    return catalog_models(make_id)


@router.get("", response_model=List[VehicleOut])
def list_vehicles(include_archived: bool = False, q: Optional[str] = None, year: Optional[int] = None,
                  client_user_id: Optional[int] = None,
                  limit: Optional[int] = Query(None, ge=1, le=500), offset: int = Query(0, ge=0),
                  user: User = Depends(require_roles("client", "admin")),
                  db: Session = Depends(get_db)):
    query = select(Vehicle).order_by(Vehicle.id)
    if not is_admin(user, db):
        query = query.where(Vehicle.client_user_id == user.id)
    if client_user_id is not None:
        query = query.where(Vehicle.client_user_id == client_user_id)
    if not include_archived:
        query = query.where(Vehicle.archived_at.is_(None))
    if year is not None:
        query = query.where(Vehicle.production_year == year)
    for term in (q or "").split():
        query = query.where(or_(*(column.icontains(term, autoescape=True)
                                for column in (Vehicle.vin, Vehicle.brand, Vehicle.model, Vehicle.plate_number))))
    return db.scalars(query.offset(offset).limit(limit)).all()


@router.post("", response_model=VehicleOut, status_code=201)
def create_vehicle(data: VehicleIn, user: User = Depends(require_roles("client", "admin")),
                   db: Session = Depends(get_db)):
    owner_id = user.id
    if is_admin(user, db):
        client = db.get(User, data.client_user_id) if data.client_user_id else None
        if client is None or client.deleted_at is not None \
                or db.get(Role, client.role_id).code != "client":
            raise HTTPException(status_code=422,
                                detail="Укажите client_user_id существующего клиента")
        owner_id = client.id
    ensure_vin_free(db, data.vin)
    vehicle = Vehicle(client_user_id=owner_id, **data.model_dump(exclude={"client_user_id"}))
    db.add(vehicle)
    db.commit()
    db.refresh(vehicle)
    return vehicle


@router.get("/{vehicle_id}", response_model=VehicleOut)
def get_vehicle(vehicle_id: int, user: User = Depends(require_roles("client", "admin")),
                db: Session = Depends(get_db)):
    return get_accessible(db, vehicle_id, user)


@router.patch("/{vehicle_id}", response_model=VehicleOut)
def update_vehicle(vehicle_id: int, data: VehicleUpdate,
                   user: User = Depends(require_roles("client", "admin")),
                   db: Session = Depends(get_db)):
    """Без смены VIN: правим ту же машину. Со сменой VIN (если есть история): новая машина,
    старая уходит в архив и остаётся в истории с прежними данными."""
    vehicle = get_accessible(db, vehicle_id, user)
    if vehicle.archived_at is not None:
        raise HTTPException(status_code=409, detail="Автомобиль в архиве, изменить его нельзя")

    changes = data.model_dump(exclude_unset=True)
    for field in ("brand", "model"):
        if field in changes and changes[field] is None:
            del changes[field]  # обязательные поля нельзя обнулить

    new_vin = changes.get("vin")
    if "vin" in changes:
        if new_vin is None and vehicle.vin is not None:
            raise HTTPException(status_code=422,
                                detail="VIN нельзя удалить, его можно только заменить")
        ensure_vin_free(db, new_vin, exclude_id=vehicle.id)

    vin_replaced = vehicle.vin is not None and new_vin is not None and new_vin != vehicle.vin
    has_history = db.scalar(
        select(Appointment.id).where(Appointment.vehicle_id == vehicle.id).limit(1)
    ) is not None

    if vin_replaced and has_history:
        fields = ("vin", "plate_number", "brand", "model", "production_year")
        new_car = Vehicle(
            client_user_id=vehicle.client_user_id,
            **{f: changes.get(f, getattr(vehicle, f)) for f in fields},
        )
        vehicle.archived_at = datetime.utcnow()
        # У старой машины VIN уникален, поэтому сначала освобождаем его в архиве
        db.add(new_car)
        db.flush()
        # Предстоящие записи переезжают на новую машину, прошлые остаются на старой
        db.execute(
            update(Appointment)
            .where(Appointment.vehicle_id == vehicle.id,
                   Appointment.status.in_(("new", "confirmed")),
                   Appointment.ends_at >= datetime.now())
            .values(vehicle_id=new_car.id)
        )
        db.commit()
        db.refresh(new_car)
        return new_car

    for field, value in changes.items():
        setattr(vehicle, field, value)
    db.commit()
    db.refresh(vehicle)
    return vehicle


@router.delete("/{vehicle_id}", status_code=204)
def delete_vehicle(vehicle_id: int, user: User = Depends(require_roles("client", "admin")),
                   db: Session = Depends(get_db)):
    vehicle = get_accessible(db, vehicle_id, user, lock=True)
    if vehicle.archived_at is not None:
        return
    statuses = db.scalars(select(Appointment.status).where(
        Appointment.vehicle_id == vehicle.id
    ).distinct()).all()
    if any(status in ACTIVE for status in statuses):
        raise HTTPException(status_code=409,
                            detail="Нельзя удалить: у автомобиля есть активные записи")
    if statuses:
        vehicle.archived_at = datetime.utcnow()
    else:
        db.delete(vehicle)
    db.commit()
